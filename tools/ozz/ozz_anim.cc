// ozz-animation for the browser: a small C interface over ozz's skeleton, sampling and blending, compiled to
// WebAssembly by tools/ozz/build.sh. The game builds a rig from a character's bones and clips at load time, then asks
// for one blended pose a frame. ozz does the sampling and blending; three.js only skins the result.
//
// All joint data crosses the boundary as 10 floats per joint: translation xyz, rotation xyzw, scale xyz, in the
// caller's joint order. ozz keeps joints in its own depth-first order, so each rig keeps the mapping between the two.
#include <emscripten.h>

#include <cmath>
#include <cstdlib>
#include <memory>
#include <string>
#include <vector>

#include "ozz/animation/offline/animation_builder.h"
#include "ozz/animation/offline/animation_optimizer.h"
#include "ozz/animation/offline/raw_animation.h"
#include "ozz/animation/offline/raw_skeleton.h"
#include "ozz/animation/offline/skeleton_builder.h"
#include "ozz/animation/runtime/animation.h"
#include "ozz/animation/runtime/blending_job.h"
#include "ozz/animation/runtime/sampling_job.h"
#include "ozz/animation/runtime/skeleton.h"
#include "ozz/base/containers/vector.h"
#include "ozz/base/maths/simd_math.h"
#include "ozz/base/maths/soa_transform.h"
#include "ozz/base/memory/unique_ptr.h"
#include "ozz/base/span.h"

using ozz::animation::Animation;
using ozz::animation::BlendingJob;
using ozz::animation::SamplingJob;
using ozz::animation::Skeleton;
using ozz::animation::offline::RawAnimation;
using ozz::animation::offline::RawSkeleton;
using ozz::math::SoaTransform;

namespace {

struct Clip {
  ozz::unique_ptr<Animation> animation;
  std::unique_ptr<SamplingJob::Context> context;
  ozz::vector<SoaTransform> locals;
};

struct Rig {
  ozz::unique_ptr<Skeleton> skeleton;
  std::vector<int> order;   // ozz joint index -> caller's joint index
  std::vector<std::unique_ptr<Clip>> clips;
  ozz::vector<SoaTransform> blended;
};

std::vector<std::unique_ptr<Rig>> g_rigs;

ozz::math::Transform ReadTransform(const float* f) {
  ozz::math::Transform t;
  t.translation = ozz::math::Float3(f[0], f[1], f[2]);
  float len = std::sqrt(f[3] * f[3] + f[4] * f[4] + f[5] * f[5] + f[6] * f[6]);
  if (len < 1e-8f) {
    t.rotation = ozz::math::Quaternion::identity();
  } else {
    t.rotation = ozz::math::Quaternion(f[3] / len, f[4] / len, f[5] / len, f[6] / len);
  }
  t.scale = ozz::math::Float3(f[7], f[8], f[9]);
  return t;
}

void AddJoint(RawSkeleton::Joint::Children* out, int index, int count, const int* parents, const float* rest) {
  RawSkeleton::Joint joint;
  joint.name = std::to_string(index).c_str();
  joint.transform = ReadTransform(rest + index * 10);
  for (int i = 0; i < count; ++i) {
    if (parents[i] == index) AddJoint(&joint.children, i, count, parents, rest);
  }
  out->push_back(joint);
}

Rig* GetRig(int id) { return id >= 0 && id < static_cast<int>(g_rigs.size()) ? g_rigs[id].get() : nullptr; }

}  // namespace

extern "C" {

// Build a skeleton. parents[i] is the index of joint i's parent, or -1. rest is 10 floats per joint.
// Returns a rig id, or -1 if ozz rejects the skeleton.
EMSCRIPTEN_KEEPALIVE int ozz_rig_create(int count, const int* parents, const float* rest) {
  RawSkeleton raw;
  for (int i = 0; i < count; ++i) {
    if (parents[i] < 0) AddJoint(&raw.roots, i, count, parents, rest);
  }
  if (!raw.Validate() || raw.num_joints() != count) return -1;
  auto rig = std::make_unique<Rig>();
  rig->skeleton = ozz::animation::offline::SkeletonBuilder()(raw);
  if (!rig->skeleton) return -1;
  const int n = rig->skeleton->num_joints();
  rig->order.resize(n);
  for (int j = 0; j < n; ++j) rig->order[j] = std::atoi(rig->skeleton->joint_names()[j]);
  rig->blended.resize(rig->skeleton->num_soa_joints());
  g_rigs.push_back(std::move(rig));
  return static_cast<int>(g_rigs.size()) - 1;
}

// Add a clip: `frames` poses evenly spaced over `duration` seconds, each `count` joints of 10 floats in the
// caller's joint order. Returns the clip's index in this rig, or -1.
EMSCRIPTEN_KEEPALIVE int ozz_rig_add_clip(int id, float duration, int frames, const float* keys) {
  Rig* rig = GetRig(id);
  if (!rig || frames < 2 || duration <= 0.f) return -1;
  const int n = rig->skeleton->num_joints();
  RawAnimation raw;
  raw.duration = duration;
  raw.tracks.resize(n);
  for (int j = 0; j < n; ++j) {
    RawAnimation::JointTrack& track = raw.tracks[j];
    const int src = rig->order[j];
    for (int f = 0; f < frames; ++f) {
      const float time = duration * static_cast<float>(f) / static_cast<float>(frames - 1);
      const ozz::math::Transform t = ReadTransform(keys + (static_cast<size_t>(f) * n + src) * 10);
      track.translations.push_back({time, t.translation});
      track.rotations.push_back({time, t.rotation});
      track.scales.push_back({time, t.scale});
    }
  }
  if (!raw.Validate()) return -1;
  // drop the keys that add nothing: a still joint needs one key, not thirty a second
  RawAnimation lean;
  ozz::animation::offline::AnimationOptimizer optimizer;
  const RawAnimation* source = optimizer(raw, *rig->skeleton, &lean) ? &lean : &raw;
  auto clip = std::make_unique<Clip>();
  clip->animation = ozz::animation::offline::AnimationBuilder()(*source);
  if (!clip->animation) return -1;
  clip->context = std::make_unique<SamplingJob::Context>(n);
  clip->locals.resize(rig->skeleton->num_soa_joints());
  rig->clips.push_back(std::move(clip));
  return static_cast<int>(rig->clips.size()) - 1;
}

// Sample `count` clips at their time ratios (0 to 1), blend them by weight, and write the pose to `out`
// (10 floats per joint, caller's joint order). Where no clip has weight the skeleton's rest pose is used.
// Returns 1 on success.
EMSCRIPTEN_KEEPALIVE int ozz_rig_pose(int id, int count, const int* clips, const float* ratios, const float* weights, float* out) {
  Rig* rig = GetRig(id);
  if (!rig) return 0;
  std::vector<BlendingJob::Layer> layers;
  layers.reserve(count);
  for (int i = 0; i < count; ++i) {
    if (clips[i] < 0 || clips[i] >= static_cast<int>(rig->clips.size()) || weights[i] <= 0.f) continue;
    Clip* clip = rig->clips[clips[i]].get();
    SamplingJob sampling;
    sampling.animation = clip->animation.get();
    sampling.context = clip->context.get();
    sampling.ratio = ratios[i];
    sampling.output = ozz::make_span(clip->locals);
    if (!sampling.Run()) return 0;
    BlendingJob::Layer layer;
    layer.weight = weights[i];
    layer.transform = ozz::make_span(clip->locals);
    layers.push_back(layer);
  }
  BlendingJob blending;
  blending.threshold = 0.1f;
  blending.layers = ozz::span<const BlendingJob::Layer>(layers.data(), layers.size());
  blending.rest_pose = rig->skeleton->joint_rest_poses();
  blending.output = ozz::make_span(rig->blended);
  if (!blending.Run()) return 0;
  const int n = rig->skeleton->num_joints();
  float tx[4], ty[4], tz[4], rx[4], ry[4], rz[4], rw[4], sx[4], sy[4], sz[4];
  for (int s = 0; s < rig->skeleton->num_soa_joints(); ++s) {
    const SoaTransform& t = rig->blended[s];
    ozz::math::StorePtrU(t.translation.x, tx); ozz::math::StorePtrU(t.translation.y, ty); ozz::math::StorePtrU(t.translation.z, tz);
    ozz::math::StorePtrU(t.rotation.x, rx); ozz::math::StorePtrU(t.rotation.y, ry); ozz::math::StorePtrU(t.rotation.z, rz); ozz::math::StorePtrU(t.rotation.w, rw);
    ozz::math::StorePtrU(t.scale.x, sx); ozz::math::StorePtrU(t.scale.y, sy); ozz::math::StorePtrU(t.scale.z, sz);
    for (int k = 0; k < 4; ++k) {
      const int j = s * 4 + k;
      if (j >= n) break;
      float* o = out + rig->order[j] * 10;
      o[0] = tx[k]; o[1] = ty[k]; o[2] = tz[k];
      o[3] = rx[k]; o[4] = ry[k]; o[5] = rz[k]; o[6] = rw[k];
      o[7] = sx[k]; o[8] = sy[k]; o[9] = sz[k];
    }
  }
  return 1;
}

EMSCRIPTEN_KEEPALIVE int ozz_rig_joint_count(int id) {
  Rig* rig = GetRig(id);
  return rig ? rig->skeleton->num_joints() : 0;
}

}  // extern "C"

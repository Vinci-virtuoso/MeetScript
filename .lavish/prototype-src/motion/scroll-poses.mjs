import {interpolate} from 'remotion/no-react';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'};
const curve = (frame, start, end, easing) => interpolate(frame, [start, end], [0, 1], {...clamp, easing});
const smooth = t => t * t * (3 - 2 * t);
const settle = t => 1 - (1 - t) ** 3;

// Map native scroll to a Remotion timeline without loading React or a Player.
export function cardPose(progress) {
  const frame = progress * 90;
  return {reveal: curve(frame, 0, 78, smooth), artwork: curve(frame, 10, 90, smooth)};
}

export function wordPose(progress, index, count) {
  return curve(progress * (count + 2) * 6, index * 6, index * 6 + 18, settle);
}

export function panelKeyframes() {
  return Array.from({length: 13}, (_, i) => {
    const pose = curve(i, 0, 12, settle);
    return {opacity: 0.38 + pose * 0.62, transform: `translateY(${(1 - pose) * 12}px)`};
  });
}

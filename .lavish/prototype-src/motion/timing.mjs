import {Easing, interpolate} from 'remotion';

export const FPS = 30;
export const FILM_FRAMES = 192;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'};
export const ease = Easing.bezier(0.2, 0.75, 0.18, 1);
export const ramp = (frame, first, last) => interpolate(frame, [first, last], [0, 1], clamp);
export const reveal = (frame, first, last) => interpolate(frame, [first, last], [0, 1], {...clamp, easing: ease});


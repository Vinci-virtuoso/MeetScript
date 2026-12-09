import React from 'react';
import {AbsoluteFill, Composition, interpolate, registerRoot, useCurrentFrame} from 'remotion';
import {FILM_FRAMES, FPS, ramp, reveal} from './timing.mjs';
import './film.css';

const beats = [
  {label: 'INBOX', title: 'An invitation arrives.', lines: ['Design crit: onboarding flow v3', 'Organizer is new to your workspace'], badge: 'NEEDS APPROVAL'},
  {label: 'SCHEDULED', title: 'You approve it first.', lines: ['Wednesday, 9 December', '14:00 GMT · Google Meet'], badge: 'APPROVED & SCHEDULED'},
  {label: 'RECAP', title: 'The notes come with receipts.', lines: ['Keep recording controls at the top.', 'Product design review'], badge: 'SOURCE 03:24 ↗'},
];

function Seal({index}) {
  const shared = {fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round'};
  return <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
    {index === 0 && <g {...shared}><rect x="7" y="10" width="26" height="20" rx="3"/><path d="M8 13l12 9 12-9"/></g>}
    {index === 1 && <g {...shared}><rect x="8" y="10" width="24" height="23" rx="3"/><path d="M8 17h24M14 7v6m12-6v6m-12 12 4 4 8-9"/></g>}
    {index === 2 && <g {...shared}><path d="M12 7h12l6 6v20H12zM23 7v7h7M16 20h10m-10 5h10"/></g>}
  </svg>;
}

function Ticket({index, frame}) {
  const starts = [0, 61, 120];
  const local = frame - starts[index];
  const entry = index === 0 ? reveal(local, -10, 13) : reveal(local, -1, 17);
  const exit = index === 2 ? 0 : reveal(frame, starts[index + 1] - 8, starts[index + 1] + 8);
  const x = (1 - entry) * 92 - exit * 72;
  const depth = 1 - (1 - entry) * 0.055 - exit * 0.035;
  const beat = beats[index];
  return <div className="film-ticket" style={{opacity: entry * (1 - exit), transform: `translate(${x}px, ${(1 - entry) * 22 - exit * 10}px) scale(${depth}) rotate(${(1 - entry) * 2 - exit * 2}deg)`}}>
    <div className="film-ticket-top"><div className="film-seal"><Seal index={index}/></div><span className="film-label">0{index + 1} / {beat.label}</span></div>
    <div className="film-title">{beat.title}</div>
    <div className="film-lines"><strong>{beat.lines[0]}</strong><span>{beat.lines[1]}</span></div>
    <div className={'film-stub' + (index === 2 ? ' film-stub-source' : '')}>{beat.badge}</div>
  </div>;
}

export function CardFilm() {
  const frame = useCurrentFrame();
  const active = frame >= 120 ? 2 : frame >= 61 ? 1 : 0;
  const line = interpolate(frame, [0, 61, 120, 180], [0, 50, 100, 100]);
  return <AbsoluteFill className="film-scene">
    <div className="film-overline"><span className="film-mark"/>MEETSCRIPT NOTEBOOK<span className="film-fixture">SAMPLE WORKFLOW</span></div>
    <div className="film-stack film-stack-back" style={{transform: `rotate(${-7 + ramp(frame, 0, 150) * 2}deg)`}}/>
    <div className="film-stack film-stack-front" style={{transform: `rotate(${5 - ramp(frame, 0, 150) * 2}deg)`}}/>
    {beats.map((_, index) => <Ticket key={index} frame={frame} index={index}/>)}
    <div className="film-track"><div className="film-track-line"><i style={{width: `${line}%`}}/></div>
      {['Invitation', 'Approval', 'Receipt'].map((label, i) => <div key={label} className={i === active ? 'active' : ''}><b>0{i + 1}</b>{label}</div>)}
    </div>
  </AbsoluteFill>;
}

registerRoot(() => <Composition id="CardFilm" component={CardFilm} durationInFrames={FILM_FRAMES} fps={FPS} width={800} height={600}/>);

# Landing motion libraries

- GSAP 3.15.0, including ScrollTrigger and CustomEase: GreenSock Standard no-charge license. This is not the MIT license. The How it works scene ride (src/components/landing/SceneRide.tsx) is a port of the product's own `.lavish/prototype-src/motion/steps-scroll.mjs`; it uses GSAP ScrollTrigger only, with no third-party plugin, model or asset.
- three.js 0.186.1 and Lenis 1.3.27: MIT license.
- The hero typewriter is original three.js geometry authored for MeetScript (an extruded body profile, round keys with canvas legends, a platen with two knobs, a chrome lever, two ribbon spools, a name plate and a sheet drawn on a canvas texture), ported from `.lavish/prototype-src/tw/`. No third-party model, texture or photographic asset is used in the scene. The hero poster is a frame rendered from that scene.

# Journey carousel (What your agent handles)

- Remotion 4.0.549 and @remotion/player 4.0.549 (exact versions), Remotion License, https://www.remotion.dev/docs/license. Remotion Free License applies: the owner is a solopreneur (an individual, under the three-employee limit), recorded in .spec/design/DESIGN.md under "Owner decisions after approval". The landing loads the Player through a dynamic import() when the section nears the viewport, so remotion stays out of the first-route script graph.
- React 19.2.0 and React DOM 19.2.0, MIT license, render the Player.
- The composition is a port of the product's own `.lavish/prototype-src/motion/AgentCarousel.jsx` and `carousel-mount.jsx`; its code, layout and assets are written for MeetScript. The pattern (a pinned stage where scroll turns one round photo into the next, the background blends between stage colours, a dot glides along a ring of labels and notes swap at the corners) follows the 21st.dev rotating flavor slider (MIT) but no code or image from it is used.
- The four photos are CC0 1.0, copied byte for byte from `.lavish/prototype-src/motion/photos/` to `public/landing/`:

| Journey | Shipped file | Photo | Source |
|---|---|---|---|
| 1 Invite | /landing/journey-invite.jpg | overhead shot, pencil and open planner | rawpixel, https://www.rawpixel.com/image/3303840/free-photo-image-pencil-book-cc0 |
| 2 Attend | /landing/meeting.jpg | Team Meeting, Startup Stock Photos | StockSnap, https://stocksnap.io/photo/team-meeting-69TMH4ITIE |
| 3 Minutes | /landing/journey-notes.jpg | person writing in a planner beside coffee | rawpixel, https://www.rawpixel.com/image/3303949/free-photo-image-coffee-and-book-cc0 |
| 4 Ask | /landing/journey-laptop.jpg | Office Work, energepic.com | StockSnap, https://stocksnap.io/photo/office-work-42H3JH8QI5 |

Found through the Openverse API with a commercial-use filter; each lists CC0 1.0.

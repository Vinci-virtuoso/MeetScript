# Third-party code and fonts in the design prototype

| Item | Version | License | Where |
|---|---|---|---|
| three.js (core, RoundedBoxGeometry, RoomEnvironment) | 0.180.0 (local copy on the design box) | MIT | bundled and inlined in `design.html` and `landing-prototype.html` (script `#tw-scene`) |
| Geist, Geist Mono | variable, Latin subset | SIL Open Font License 1.1 | inlined in both review pages and used in the card workflow render |
| Instrument Serif (regular, italic) | Fontsource 5.3.0 Latin | SIL Open Font License 1.1 | inlined in both review pages; regular is used in the card workflow render |
| GSAP with ScrollTrigger | 3.15.1 | [GSAP Standard No-Charge License](https://gsap.com/standard-license) | bundled; pins and scrubs the How it works scenes |
| React, React DOM | 19.2.0 | MIT | bundled; renders the Remotion Player for the journey carousel |
| @remotion/player | 4.0.549 | [Remotion License](https://www.remotion.dev/docs/license) | bundled; the journey carousel composition is seeked by scroll |
| Remotion | 4.0.549 | [Remotion License](https://www.remotion.dev/docs/license) | `remotion/no-react` drives the scroll timeline; the renderer exports the original sample workflow MP4 and poster. Eligible for the Free License: the owner is a solopreneur (recorded in DESIGN.md, Owner decisions after approval). |

The typewriter is original geometry written for MeetScript (`prototype-src/tw/typewriter-scene.mjs`). No model, image or code from Platen, Linea, Code and Chill or 21st.dev is used. The build pins `three@0.186.1` (motion platform skill).

## Journey carousel photos (CC0 1.0, inlined as 900x900 JPEG crops)

| Slide | Photo | Source |
|---|---|---|
| 1 Invite | overhead shot pencil open planner | rawpixel, https://www.rawpixel.com/image/3303840/free-photo-image-pencil-book-cc0 |
| 2 Attend | Team Meeting, Startup Stock Photos | StockSnap, https://stocksnap.io/photo/team-meeting-69TMH4ITIE |
| 3 Minutes | person writing life planner coffee | rawpixel, https://www.rawpixel.com/image/3303949/free-photo-image-coffee-and-book-cc0 |
| 4 Ask | Office Work, energepic.com | StockSnap, https://stocksnap.io/photo/office-work-42H3JH8QI5 |

Found through the Openverse API with a commercial-use filter; each lists CC0 1.0. The carousel motion follows the pattern of the 21st.dev "rotating-flavor-slider" (MIT) but its code, layout and assets are written for MeetScript; no code or images from it are used.

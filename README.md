# Panagiotis Tsoukas · Portfolio

Personal portfolio of an Electrical & SCADA Engineer working on utility-scale solar PV.

The whole site sits on a real-time 3D solar plant ("From Sun to Grid"). The sun rises on load, the single-axis trackers wake up row by row and follow it, and energy pulses run along the cables to the MV station. As you scroll, the camera flies through the plant and the sun travels from sunrise to sunset.

## Sections

- **Hero:** name, focus, key numbers and a live (simulated) SCADA readout. Move the mouse to steer the sun.
- **About:** profile, quick facts, numbers.
- **Experience:** timeline with tabbed responsibilities.
- **SCADA architecture:** an interactive diagram of how a PV plant talks to the grid (field → RTU/PLC → fibre ring → SCADA/PPC → substation → TSO). Animated packets show telemetry going up and setpoints coming down.
- **PPC demo:** a simplified Power Plant Controller. Change the operator setpoint and ramp-rate limit, pass a cloud, trigger an over-frequency (LFSM-O) event.
- **Skills, projects, contact.**

## Tech

Plain HTML, CSS and JavaScript modules, no build step.

- [Three.js](https://threejs.org/) r170 (loaded from jsDelivr) for the 3D scene
- Canvas 2D for the PPC chart, inline SVG for the SCADA diagram
- Respects `prefers-reduced-motion`; falls back to a static background without WebGL

```
index.html
css/style.css
js/scene.js   3D plant, sun, camera path
js/ui.js      nav, mobile menu, reveals, counters, tabs, contact form
js/scada.js   SCADA architecture explorer
js/ppc.js     PPC simulator
cv/           downloadable CV
```

## Run locally

Any static server works, for example:

```
python -m http.server 5173
```

Then open http://localhost:5173.

## Deploy on GitHub Pages

1. Push these files to the root of a repository (for example `PanosTsoukas.github.io`).
2. In the repository, go to **Settings → Pages** and pick the `main` branch, root folder.
3. The site goes live at `https://panostsoukas.github.io/`.

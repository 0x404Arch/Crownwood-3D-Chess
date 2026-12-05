# Crownwood 3D Chess

A Three.js 3D chess game with Classic Staunton walnut-and-ivory pieces, rotating orbit camera controls, mobile touch ergonomics, Computer AI opponents, live move timer, and material plus match win–loss scoring.

![chess](src/assets/chess.png)

## Get Started

### Prerequisites

- Node.js 18+
- npm

### Installation & Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Production Build

```bash
npm run build
npm run preview
```

## Controls

- **Select & Move**: Tap or click a piece, then tap a highlighted legal square.
- **Rotate Camera**: Drag anywhere on the viewport to orbit in 3D; pinch with two fingers (or scroll) to zoom.
- **Camera Presets & Match Setup**: Use the collapsible bottom dock to switch views (**White**, **Black**, **Angle**, **Top**), undo moves, inspect move history, configure **Move Timer** (`Stopwatch`, `30s`, `60s`), or start a new game against the Computer.

---

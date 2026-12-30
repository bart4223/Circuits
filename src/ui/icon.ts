// The app icon: a fat resistor on a green board, with few shapes so that it reads when small.

const SIZE = 512;

export function drawIcon(): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d")!;

  // the board, with the margin that macOS icons have around them
  const tile = g.createLinearGradient(50, 50, 462, 462);
  tile.addColorStop(0, "#1f8a70");
  tile.addColorStop(1, "#0a3b33");
  g.fillStyle = tile;
  g.beginPath();
  g.roundRect(50, 50, 412, 412, 94);
  g.fill();
  g.clip();

  // the wire
  g.strokeStyle = "#e3e7ec";
  g.lineWidth = 30;
  g.beginPath();
  g.moveTo(40, 372);
  g.lineTo(472, 140);
  g.stroke();

  // the body lies along the wire
  g.translate(256, 256);
  g.rotate(Math.atan2(-232, 432));
  const body = () => {
    g.beginPath();
    g.roundRect(-165, -78, 330, 156, 70);
  };
  g.shadowColor = "rgb(0 0 0 / .35)";
  g.shadowBlur = 24;
  g.shadowOffsetY = 16;
  g.fillStyle = "#e9c98f";
  body();
  g.fill();
  g.shadowColor = "transparent";
  body();
  g.clip();

  // 330 ohms: orange, orange, brown and gold
  for (const [x, color] of [[-108, "#f08a1d"], [-48, "#f08a1d"], [12, "#7a4a22"], [88, "#d4a017"]] as const) {
    g.fillStyle = color;
    g.fillRect(x, -80, 34, 160);
  }
  const shine = g.createLinearGradient(0, -78, 0, 78);
  shine.addColorStop(0, "rgb(255 255 255 / .45)");
  shine.addColorStop(0.4, "rgb(255 255 255 / 0)");
  shine.addColorStop(1, "rgb(0 0 0 / .3)");
  g.fillStyle = shine;
  g.fillRect(-170, -80, 340, 160);
  return canvas.toDataURL("image/png");
}

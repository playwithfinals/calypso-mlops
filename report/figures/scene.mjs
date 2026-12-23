// Scene for the MLOps workflow figure, drawn in the same idiom as the Calypso report figures:
// rounded boxes, bold title + coloured subtitle, plain connector lines, short labels, one decision.
const C = {
  blue:   { s: "#228be6", f: "#e7f5ff" },
  green:  { s: "#40c057", f: "#ebfbee" },
  red:    { s: "#fa5252", f: "#fff5f5" },
  violet: { s: "#7950f2", f: "#f3f0ff" },
  yellow: { s: "#fab005", f: "#fff9db" },
  teal:   { s: "#12b886", f: "#e6fcf5" },
  gray:   { s: "#868e96", f: "#f8f9fa" },
  brown:  { s: "#a18072", f: "#f8f0ec" },
};
const W = 380, H = 190, GX = 110, GY = 150;
const col = (i) => 40 + i * (W + GX);
const row = (j) => 40 + j * (H + GY);
const INK = "#1e1e1e";

export function scene() {
  const sk = [];
  const box = (id, i, j, title, sub, color, kind = "rectangle") => {
    const x = col(i), y = row(j);
    sk.push({ type: kind, id, x, y, width: W, height: H, strokeColor: C[color].s, backgroundColor: C[color].f,
      fillStyle: "solid", strokeWidth: 2, roughness: 1, roundness: { type: 3 } });
    sk.push({ type: "text", id: id + "_t", x: x + W / 2, y: y + H / 2 - (sub ? 46 : 20), text: title, fontSize: 34,
      fontFamily: 5, strokeColor: INK, center: x + W / 2 });
    if (sub) sk.push({ type: "text", id: id + "_s", x: x + W / 2, y: y + H / 2 + 8, text: sub, fontSize: 25,
      fontFamily: 5, strokeColor: C[color].s, center: x + W / 2 });
  };
  const line = (x1, y1, pts) => sk.push({ type: "line", x: x1, y: y1, points: pts, strokeColor: INK, strokeWidth: 2,
    roughness: 0, roundness: null });
  const label = (text, x, y) => sk.push({ type: "text", x, y, text, fontSize: 25, fontFamily: 5, strokeColor: "#343a40" });

  box("a", 0, 0, "Argo profiles", "100 real, check code", "blue");
  box("b", 1, 0, "build dataset", "features + faults", "green");
  box("c", 2, 0, "train and search", "16 runs in MLflow", "red");
  box("g", 2, 1, "gate passed ?", "", "violet", "diamond");
  box("s", 3, 1, "stop", "no release, CI fails", "gray");
  box("r", 1, 1, "register", "alias champion", "blue");
  box("p", 0, 1, "package", "Docker image", "green");
  box("v", 0, 2, "serve", "FastAPI /predict", "red");
  box("m", 1, 2, "log and watch", "JSON logs, PSI", "yellow");
  box("t", 2, 2, "retrain", "when drift shows", "brown");

  // connectors (plain lines, as in the other figures)
  const mid = (i, j) => [col(i) + W / 2, row(j) + H / 2];
  line(col(0) + W, row(0) + H / 2, [[0, 0], [GX, 0]]);
  line(col(1) + W, row(0) + H / 2, [[0, 0], [GX, 0]]);
  line(col(2) + W / 2, row(0) + H, [[0, 0], [0, GY]]);                       // train -> gate
  line(col(2), row(1) + H / 2, [[0, 0], [-GX, 0]]);                          // gate -> register (yes)
  line(col(2) + W, row(1) + H / 2, [[0, 0], [GX, 0]]);                       // gate -> stop (no)
  line(col(1), row(1) + H / 2, [[0, 0], [-GX, 0]]);                          // register -> package
  line(col(0) + W / 2, row(1) + H, [[0, 0], [0, GY]]);                       // package -> serve
  line(col(0) + W, row(2) + H / 2, [[0, 0], [GX, 0]]);                       // serve -> log
  line(col(1) + W, row(2) + H / 2, [[0, 0], [GX, 0]]);                       // log -> retrain
  label("yes", col(1) + W + 32, row(1) + H / 2 - 40);
  label("no", col(2) + W + 44, row(1) + H / 2 - 40);
  label("drift", col(1) + W + 28, row(2) + H / 2 - 40);
  return sk;
}
export const SIZE = { w: col(3) + W + 40, h: row(2) + H + 40 };

// Fire Craft Multiplayer Server (สำหรับรันบน Redmi 9A ใน Termux)
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8080;
const wss = new WebSocketServer({ host: "0.0.0.0", port: PORT });

// เก็บข้อมูลห้อง: { players: Map<cid, {ws, cid, name, x, y, face}>, blocks: Map<string, [x,y,b]> }
const rooms = new Map();

function getRoom(code) {
  if (!rooms.has(code)) {
    rooms.set(code, { players: new Map(), blocks: new Map(), timer: null });
  }
  const r = rooms.get(code);
  if (r.timer) { clearTimeout(r.timer); r.timer = null; }
  return r;
}

function broadcast(roomObj, exceptCid, payload) {
  const msg = JSON.stringify(payload);
  for (const [id, pl] of roomObj.players) {
    if (id !== exceptCid && pl.ws.readyState === 1) {
      pl.ws.send(msg);
    }
  }
}

wss.on("connection", (ws) => {
  let myRoom = null;
  let myCid = null;

  ws.on("message", (raw) => {
    let d;
    try { d = JSON.parse(raw); } catch { return; }

    if (d.op === "join" && d.room && d.cid) {
      const code = String(d.room).toUpperCase().slice(0, 12);
      myRoom = code;
      myCid = String(d.cid);
      const r = getRoom(code);

      const player = {
        ws,
        cid: myCid,
        name: String(d.name || "Player").slice(0, 16),
        x: Number(d.x) || 150,
        y: Number(d.y) || 25,
        face: Number(d.face) || 1
      };
      r.players.set(myCid, player);

      // ส่งรายชื่อเพื่อนและบล็อกที่แก้ไว้ให้คนที่เพิ่งเข้ามา
      const list = Array.from(r.players.values()).map(({ cid, name, x, y, face }) => ({ cid, name, x, y, face }));
      ws.send(JSON.stringify({
        op: "welcome",
        room: code,
        players: list,
        blocks: Array.from(r.blocks.values())
      }));

      broadcast(r, myCid, { op: "pjoin", cid: myCid, name: player.name, x: player.x, y: player.y, face: player.face });
      console.log(`[+] ${player.name} joined room ${code} (${r.players.size} players)`);
      return;
    }

    if (!myRoom || !myCid) return;
    const r = rooms.get(myRoom);
    if (!r) return;

    if (d.op === "pos") {
      const pl = r.players.get(myCid);
      if (pl) { pl.x = d.x; pl.y = d.y; pl.face = d.face || 1; }
      broadcast(r, myCid, { op: "pos", cid: myCid, x: d.x, y: d.y, face: d.face || 1 });
    } else if (d.op === "blk") {
      r.blocks.set(`${d.x},${d.y}`, [d.x, d.y, d.b]);
      broadcast(r, myCid, { op: "blk", x: d.x, y: d.y, b: d.b });
    } else if (d.op === "blks" && Array.isArray(d.list)) {
      for (const [x, y, b] of d.list) r.blocks.set(`${x},${y}`, [x, y, b]);
      broadcast(r, myCid, { op: "blks", list: d.list });
    } else if (d.op === "chat") {
      broadcast(r, myCid, { op: "chat", name: String(d.name || "?").slice(0, 16), text: String(d.text || "").slice(0, 120) });
    }
  });

  ws.on("close", () => {
    if (!myRoom || !myCid) return;
    const r = rooms.get(myRoom);
    if (!r) return;
    const pl = r.players.get(myCid);
    r.players.delete(myCid);
    broadcast(r, myCid, { op: "pleave", cid: myCid });
    console.log(`[-] ${pl ? pl.name : myCid} left room ${myRoom} (${r.players.size} left)`);
    if (r.players.size === 0) {
      r.timer = setTimeout(() => rooms.delete(myRoom), 30 * 60 * 1000);
    }
  });
});

console.log(`Fire Craft Multiplayer Server running on ws://0.0.0.0:${PORT}`);

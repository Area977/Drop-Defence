import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const RELAY_HTTP = process.env.RELAY_HTTP || "https://drop-defence-relay.area977.workers.dev";
const RELAY_WS = process.env.RELAY_WS || "wss://drop-defence-relay.area977.workers.dev/ws";

const usedCodes = new Set();
function pickCode() {
  let code;
  do {
    code = String(9000 + Math.floor(Math.random() * 1000));
  } while (usedCodes.has(code));
  usedCodes.add(code);
  return code;
}

function toFullwidth(digits) {
  return digits.replace(/[0-9]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0xfee0));
}

function openClient(code, role, sessionId, extra = "") {
  const url = `${RELAY_WS}?code=${encodeURIComponent(code)}&role=${encodeURIComponent(role)}&sessionId=${encodeURIComponent(sessionId)}${extra}`;
  const ws = new WebSocket(url);
  const queue = [];
  const waiters = [];

  const pushMsg = (raw) => {
    let parsed = raw;
    if (raw !== "pong" && raw !== "ping") {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = raw;
      }
    }
    const idx = waiters.findIndex((w) => w.pred(parsed));
    if (idx !== -1) {
      const [w] = waiters.splice(idx, 1);
      clearTimeout(w.timer);
      w.resolve(parsed);
      return;
    }
    queue.push(parsed);
  };

  ws.addEventListener("message", (ev) => {
    pushMsg(String(ev.data));
  });

  const openPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`WS open timeout (${role} ${code})`)), 10000);
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      resolve();
    });
    ws.addEventListener("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`WS open error (${role} ${code}): ${err?.message || "unknown"}`));
    });
  });

  const client = {
    ws,
    waitFor(pred, label = "message", timeoutMs = 10000) {
      const qIdx = queue.findIndex(pred);
      if (qIdx !== -1) {
        return Promise.resolve(queue.splice(qIdx, 1)[0]);
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const wIdx = waiters.indexOf(entry);
          if (wIdx !== -1) waiters.splice(wIdx, 1);
          reject(new Error(`Timeout waiting for ${label} (${role} ${code}). Queue: ${JSON.stringify(queue)}`));
        }, timeoutMs);
        const entry = { pred, resolve, timer };
        waiters.push(entry);
      });
    },
    sendJson(obj) {
      ws.send(JSON.stringify(obj));
    },
    async leave() {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "leave" }));
        } catch {}
      }
      await new Promise((r) => setTimeout(r, 80));
      try {
        ws.close();
      } catch {}
    },
    close() {
      try {
        ws.close();
      } catch {}
    },
    getQueue() {
      return queue;
    },
  };

  return openPromise.then(() => client);
}

async function testIndexScriptSyntax() {
  const indexPath = path.resolve(import.meta.dirname, "..", "index.html");
  const html = fs.readFileSync(indexPath, "utf8");
  assert.ok(!html.includes("peerjs"), "PeerJS reference must be removed from index.html");
  const matches = [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
  const inlineScripts = matches.filter((m) => m[2].trim().length > 0);
  assert.ok(inlineScripts.length >= 1, "index.html should contain inline game script");
  for (let i = 0; i < inlineScripts.length; i++) {
    const attrs = inlineScripts[i][1] || "";
    const body = inlineScripts[i][2];
    if (/type\s*=\s*["']importmap["']/i.test(attrs)) {
      const parsed = JSON.parse(body);
      assert.ok(parsed && typeof parsed.imports === "object", "importmap must define imports");
    } else {
      new vm.Script(body, { filename: `index.html#script-${i}` });
    }
  }
  console.log("PASS: index.html inline script syntax & PeerJS removal");
}

async function testHealth() {
  const res = await fetch(`${RELAY_HTTP}/health`);
  assert.equal(res.status, 200, "GET /health should return 200");
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, "drop-defence-relay");
  console.log("PASS: GET /health");
}

async function testPairFullwidthRelayPingAndRematch() {
  const code = pickCode();
  const host = await openClient(code, "host", `host-${code}`);
  try {
    const readyH = await host.waitFor((m) => m?.t === "_ready", "host _ready");
    assert.equal(readyH.role, "host");
    assert.equal(readyH.code, code);

    // Ping/pong auto-response
    host.ws.send("ping");
    const pong = await host.waitFor((m) => m === "pong", "pong");
    assert.equal(pong, "pong");

    // Second host rejected with room-in-use
    const dupHost = await openClient(code, "host", `dup-${code}`);
    const dupErr = await dupHost.waitFor((m) => m?.t === "_error", "room-in-use");
    assert.equal(dupErr.code, "room-in-use");
    dupHost.close();

    // Guest joins using fullwidth digits
    const guest = await openClient(toFullwidth(code), "join", `guest-${code}`);
    try {
      const startH = await host.waitFor((m) => m?.t === "_start", "host _start");
      const startG = await guest.waitFor((m) => m?.t === "_start", "guest _start");
      assert.equal(typeof startH.seed, "number");
      assert.ok(startH.seed > 0);
      assert.equal(startH.seed, startG.seed, "host and guest must share identical seed");

      // Third player rejected with room-full
      const third = await openClient(code, "join", `third-${code}`);
      const thirdErr = await third.waitFor((m) => m?.t === "_error", "room-full");
      assert.equal(thirdErr.code, "room-full");
      third.close();

      // Bidirectional state relay
      host.sendJson({ type: "state", coreHp: 88, maxCoreHp: 100, wave: 3, soldiers: 4, walls: 12, kills: 9 });
      const stG = await guest.waitFor((m) => m?.type === "state", "guest state");
      assert.equal(stG.coreHp, 88);
      assert.equal(stG.wave, 3);
      assert.equal(stG.soldiers, 4);
      assert.equal(stG.walls, 12);

      // send_monster allowed kind relayed, disallowed kind ("boss") dropped
      host.sendJson({ type: "send_monster", kind: "boss" });
      host.sendJson({ type: "send_monster", kind: "orc" });
      const monG = await guest.waitFor((m) => m?.type === "send_monster", "guest send_monster");
      assert.equal(monG.kind, "orc", "disallowed 'boss' must be filtered and 'orc' relayed");

      // Forfeit -> ended
      guest.sendJson({ type: "forfeit", reason: "測試投降" });
      const fH = await host.waitFor((m) => m?.type === "forfeit", "host forfeit");
      assert.equal(fH.reason, "測試投降");

      // Mutual rematch -> fresh _start with rematch: true and new seed
      host.sendJson({ type: "rematch_request" });
      const rmG = await guest.waitFor((m) => m?.type === "rematch_request", "guest rematch_request");
      assert.equal(rmG.type, "rematch_request");
      guest.sendJson({ type: "rematch_request" });
      const reStartH = await host.waitFor((m) => m?.t === "_start" && m?.rematch === true, "host rematch _start");
      const reStartG = await guest.waitFor((m) => m?.t === "_start" && m?.rematch === true, "guest rematch _start");
      assert.equal(reStartH.seed, reStartG.seed);
      assert.ok(reStartH.seed > 0);

      console.log("PASS: pair, fullwidth, ping/pong, room-in-use, room-full, state, monster filter, forfeit, rematch");
    } finally {
      await guest.leave();
    }
  } finally {
    await host.leave();
  }
}

async function testLobbyHostDropAndReconnect() {
  const code = pickCode();
  const hostSession = `h-drop-${code}`;
  const host1 = await openClient(code, "host", hostSession);
  await host1.waitFor((m) => m?.t === "_ready", "host1 _ready");
  // Simulate mobile app-switch dropping the host socket without sending leave
  host1.close();
  await new Promise((r) => setTimeout(r, 250));

  const guest = await openClient(code, "join", `g-wait-${code}`);
  try {
    const waiting = await guest.waitFor((m) => m?.t === "_waiting_host", "guest _waiting_host");
    assert.ok(waiting.graceMs > 0);

    const host2 = await openClient(code, "host", hostSession, "&resume=1");
    try {
      const resumed = await host2.waitFor((m) => m?.t === "_ready" && m?.resumed === true, "host2 _ready resumed");
      assert.equal(resumed.code, code);
      const startH = await host2.waitFor((m) => m?.t === "_start", "host2 _start");
      const startG = await guest.waitFor((m) => m?.t === "_start", "guest _start");
      assert.equal(startH.seed, startG.seed);
      console.log("PASS: lobby host drop + guest waiting + host reconnect -> _start");
    } finally {
      await host2.leave();
    }
  } finally {
    await guest.leave();
  }
}

async function testMidMatchDisconnectAndReconnect() {
  const code = pickCode();
  const hostSession = `h-mid-${code}`;
  const guestSession = `g-mid-${code}`;
  const host = await openClient(code, "host", hostSession);
  try {
    await host.waitFor((m) => m?.t === "_ready", "host _ready");
    const guest1 = await openClient(code, "join", guestSession);
    const startH = await host.waitFor((m) => m?.t === "_start", "host _start");
    await guest1.waitFor((m) => m?.t === "_start", "guest1 _start");

    // Simulate mid-match drop by guest
    guest1.close();
    const reconH = await host.waitFor((m) => m?.t === "_peer_reconnecting", "host _peer_reconnecting");
    assert.equal(reconH.role, "join");
    assert.ok(reconH.graceMs >= 10000);

    // Guest reconnects with same sessionId
    const guest2 = await openClient(code, "join", guestSession, "&resume=1");
    try {
      const resG = await guest2.waitFor((m) => m?.t === "_resumed", "guest2 _resumed");
      assert.equal(resG.seed, startH.seed);
      const peerOkH = await host.waitFor((m) => m?.t === "_peer_reconnected", "host _peer_reconnected");
      assert.equal(peerOkH.role, "join");
      console.log("PASS: mid-match disconnect -> _peer_reconnecting -> _resumed / _peer_reconnected");
    } finally {
      await guest2.leave();
    }
  } finally {
    await host.leave();
  }
}

async function testRoomNotFound() {
  const code = pickCode();
  const guest = await openClient(code, "join", `missing-${code}`);
  const err = await guest.waitFor((m) => m?.t === "_error", "room-not-found");
  assert.equal(err.code, "room-not-found");
  guest.close();
  console.log("PASS: room-not-found");
}

async function testCoopV3Relay() {
  const code = pickCode();
  const host = await openClient(code, "host", `coop-h-${code}`);
  try {
    await host.waitFor((m) => m?.t === "_ready", "coop host _ready");
    const guest = await openClient(code, "join", `coop-g-${code}`);
    try {
      await host.waitFor((m) => m?.t === "_start", "coop host _start");
      await guest.waitFor((m) => m?.t === "_start", "coop guest _start");

      // 1. coop_action forwarded with server-stamped `from` (ignores spoofed from:"host")
      guest.sendJson({
        type: "coop_action",
        from: "host",
        action: "place_tower",
        seq: 7,
        payload: { col: 5, row: 6, towerType: "arrow" },
      });
      const actionMsg = await host.waitFor((m) => m?.type === "coop_action", "host coop_action");
      assert.equal(actionMsg.from, "join", "Relay must stamp server-side from='join'");
      assert.equal(actionMsg.action, "place_tower");
      assert.equal(actionMsg.seq, 7);
      assert.equal(actionMsg.payload.towerType, "arrow");

      // 2. Host-only coop_sync guard: Guest spoof must be dropped
      guest.sendJson({ type: "coop_sync", full: true, snap: { spoofed: true }, events: [] });
      await new Promise((r) => setTimeout(r, 150));
      assert.ok(
        !host.getQueue().some((m) => m?.type === "coop_sync"),
        "Guest-originated coop_sync must be dropped by relay"
      );

      host.sendJson({
        type: "coop_sync",
        full: true,
        snap: { phase: "prep", waveIndex: 0 },
        events: [{ type: "wave_ready" }],
      });
      const syncMsg = await guest.waitFor((m) => m?.type === "coop_sync", "guest coop_sync");
      assert.equal(syncMsg.from, "host");
      assert.equal(syncMsg.full, true);
      assert.equal(syncMsg.snap.phase, "prep");
      assert.equal(syncMsg.events.length, 1);

      // 3. coop_ghost relay with sanitized fields
      guest.sendJson({
        type: "coop_ghost",
        active: true,
        kind: "tower",
        towerType: "mortar",
        col: 4,
        row: 5,
        rotation: 9,
        ok: true,
      });
      const ghostMsg = await host.waitFor((m) => m?.type === "coop_ghost", "host coop_ghost");
      assert.equal(ghostMsg.from, "join");
      assert.equal(ghostMsg.kind, "tower");
      assert.equal(ghostMsg.towerType, "mortar");
      assert.equal(ghostMsg.rotation, 3, "Rotation must be clamped to 0..3");
      assert.equal(ghostMsg.ok, true);

      // 4. coop_ready relay
      guest.sendJson({ type: "coop_ready", ready: true });
      const readyMsg = await host.waitFor((m) => m?.type === "coop_ready", "host coop_ready");
      assert.equal(readyMsg.from, "join");
      assert.equal(readyMsg.ready, true);

      // 5. coop_match_end guard: Guest spoof dropped, Host ends match -> mutual rematch works
      guest.sendJson({ type: "coop_match_end", outcome: "victory" });
      await new Promise((r) => setTimeout(r, 150));
      assert.ok(
        !host.getQueue().some((m) => m?.type === "coop_match_end"),
        "Guest-originated coop_match_end must be dropped"
      );

      host.sendJson({ type: "coop_match_end", outcome: "victory" });
      const endMsg = await guest.waitFor((m) => m?.type === "coop_match_end", "guest coop_match_end");
      assert.equal(endMsg.outcome, "victory");

      guest.sendJson({ type: "rematch_request" });
      await host.waitFor((m) => m?.type === "rematch_request", "host rematch_request");
      host.sendJson({ type: "rematch_request" });
      const rmH = await host.waitFor((m) => m?.t === "_start" && m?.rematch === true, "coop host rematch");
      const rmG = await guest.waitFor((m) => m?.t === "_start" && m?.rematch === true, "coop guest rematch");
      assert.equal(rmH.seed, rmG.seed);

      console.log("PASS: coop-v3 relay (coop_action, coop_sync guard, coop_ghost, coop_ready, coop_match_end, rematch)");
    } finally {
      await guest.leave();
    }
  } finally {
    await host.leave();
  }
}

await testIndexScriptSyntax();
await testHealth();
await testRoomNotFound();
await testPairFullwidthRelayPingAndRematch();
await testLobbyHostDropAndReconnect();
await testMidMatchDisconnectAndReconnect();
await testCoopV3Relay();
console.log("ALL RELAY TESTS PASSED");

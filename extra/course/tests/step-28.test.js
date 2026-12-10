import { expect, test } from "bun:test";
import { ENGINE } from "./course.js";

// The engine run as a program, talking UCI on stdin and stdout.
function program() {
  const proc = Bun.spawn([process.execPath, ENGINE],
    { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  let text = "";
  (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of proc.stdout) text += decoder.decode(chunk);
  })();
  return {
    proc,
    send: (line) => { proc.stdin.write(line + "\n"); proc.stdin.flush(); },
    text: () => text,
    // Wait for `pattern` in the output after `from` characters.
    waitFor: async (pattern, from = 0, ms = 10000) => {
      const end = Date.now() + ms;
      while (!pattern.test(text.slice(from))) {
        if (Date.now() > end) {
          proc.kill();
          throw new Error(`no ${pattern} within ${ms} ms; got:\n${text.slice(-2000)}`);
        }
        await Bun.sleep(20);
      }
      return text.length;
    },
  };
}

test("stop ends go infinite; isready is answered while it searches", async () => {
  const p = program();
  p.send("uci");
  await p.waitFor(/uciok/);
  p.send("position startpos");
  const goAt = p.text().length;
  p.send("go infinite");
  await p.waitFor(/info depth 1 /, goAt);
  const readyAt = p.text().length;
  p.send("isready");
  await p.waitFor(/readyok/, readyAt, 2000);
  p.send("stop");
  await p.waitFor(/bestmove [a-h][1-8][a-h][1-8]/, goAt, 5000);
  p.send("quit");
  expect(await p.proc.exited).toBe(0);
}, 30000);

test("commands after go wait their turn; the end of input ends the program", async () => {
  const p = program();
  p.send("position startpos");
  p.send("go depth 2");
  p.send("position startpos moves e2e4");
  p.send("go depth 2");
  p.proc.stdin.end();
  expect(await p.proc.exited).toBe(0);
  expect(p.text().match(/^bestmove /gm)).toHaveLength(2);
}, 30000);

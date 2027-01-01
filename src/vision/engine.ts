import { useSyncExternalStore } from "react";
import type { Ask, Outline } from "./worker";
import type { Point } from "./checks";
import type { Aligned } from "./silhouette";
import type { AllGirths } from "../model/measure";
import type { Sex } from "../body/rings";

type Reply = { id: number; out?: unknown; ms?: number; err?: string };
export interface Progress {
  got: number;
  all: number;
  /** everything is here and running: the network is not needed any more */
  ready?: boolean;
}
const mb = (n: number) => Math.round(n / 1e6);
export const howFar = (p: Progress) => (p.got < 1e5 ? "Loading the networks. It only happens once." : `Loading the networks, ${mb(p.got)} of ${mb(p.all)} MB. It only happens once.`);

/** Runs the models in their own thread. If that thread ever stalls or dies it is replaced, not waited for. */
class Engine {
  private worker: Worker | null = null;
  private next = 1;
  private open = new Map<number, { ok: (r: Reply) => void; no: (e: Error) => void; timer: number }>();
  ready = false;
  /** bytes of model fetched so far */
  loading: Progress = { got: 0, all: 1 };
  private watchers = new Set<() => void>();
  watch = (f: () => void) => {
    this.watchers.add(f);
    return () => void this.watchers.delete(f);
  };

  private tell(p: Progress): void {
    this.loading = p;
    this.watchers.forEach((f) => f());
  }
  private start(): Worker {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<Reply | Progress>) => {
      if ("got" in e.data) return this.tell(e.data);
      const reply = e.data;
      const job = this.open.get(reply.id);
      if (!job) return;
      clearTimeout(job.timer);
      this.open.delete(reply.id);
      if (reply.err) {
        // the body model cannot be used again after an abort
        if (/abort|unreachable|memory/i.test(reply.err)) this.restart();
        job.no(new Error(reply.err));
      } else job.ok(reply);
    };
    w.onerror = () => this.restart();
    return w;
  }
  private restart(): void {
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    this.tell({ got: 0, all: 1 });
    for (const [, j] of this.open) {
      clearTimeout(j.timer);
      j.no(new Error("restarted"));
    }
    this.open.clear();
  }
  private ask(ask: Ask, move: Transferable[], wait: number): Promise<Reply> {
    this.worker ??= this.start();
    const id = this.next++;
    return new Promise((ok, no) => {
      const timer = window.setTimeout(() => {
        no(new Error("timeout"));
        this.open.delete(id);
        this.restart();
      }, wait);
      this.open.set(id, { ok, no, timer });
      this.worker!.postMessage({ id, ask }, move);
    });
  }
  /** Loads everything. Once this resolves, nothing else is fetched: the page works offline. */
  async warm(): Promise<void> {
    await this.ask({ do: "warm" }, [], 120_000);
    if (this.ready) return;
    this.ready = true;
    this.tell({ ...this.loading, ready: true });
  }
  async pose(image: ImageBitmap): Promise<Point[] | null> {
    return (await this.ask({ do: "pose", image }, [image], 15_000)).out as Point[] | null;
  }
  async outline(image: ImageBitmap, drawn = false): Promise<{ out: Outline | null; ms: number }> {
    const r = await this.ask({ do: "outline", image, drawn }, [image], 30_000);
    return { out: r.out as Outline | null, ms: r.ms! };
  }
  async measure(outline: Aligned, sex: Sex, h: number, w: number): Promise<{ out: AllGirths; ms: number }> {
    const r = await this.ask({ do: "measure", outline, sex, h, w }, [], 30_000);
    return { out: r.out as AllGirths, ms: r.ms! };
  }
}
export const engine = new Engine();
export const useLoading = () => useSyncExternalStore(engine.watch, () => engine.loading);

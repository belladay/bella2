import { isoDate } from "../engine/study";

/**
 * Counts active study time for whichever course is open.
 * Every tick, if the window is focused and you've touched the keyboard or mouse
 * recently, the tick's seconds go to the open course. Time is buffered in memory
 * and written to disk every minute (and on quit), so it's cheap.
 */
export interface TrackerDeps {
  now(): Date;
  /** True when the window is focused and the user isn't idle. */
  isActive(): boolean;
  save(course: string, date: string, add: { seconds?: number; questions?: number }): Promise<void>;
}

export const TICK_SECONDS = 15;
const FLUSH_EVERY_TICKS = 4;

export class StudyTracker {
  private course: string | null = null;
  private focusCourse: string | null = null;
  private pending = new Map<string, { course: string; date: string; seconds: number; questions: number }>();
  private ticks = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private deps: TrackerDeps) {}

  setCourse(course: string | null) {
    this.course = course;
  }

  /** While a focus round runs, its course gets every tick, even if you're reading notes away from the keyboard. */
  setFocusCourse(course: string | null) {
    this.focusCourse = course;
  }

  private bucket(course: string) {
    const date = isoDate(this.deps.now());
    const key = `${course}\u0000${date}`;
    let b = this.pending.get(key);
    if (!b) {
      b = { course, date, seconds: 0, questions: 0 };
      this.pending.set(key, b);
    }
    return b;
  }

  /** Called once per TICK_SECONDS. */
  tick() {
    const course = this.focusCourse ?? (this.course && this.deps.isActive() ? this.course : null);
    if (course) this.bucket(course).seconds += TICK_SECONDS;
    if (++this.ticks % FLUSH_EVERY_TICKS === 0) void this.flush();
  }

  recordQuestion(course: string) {
    this.bucket(course).questions += 1;
  }

  async flush() {
    const items = [...this.pending.values()].filter((b) => b.seconds > 0 || b.questions > 0);
    this.pending.clear();
    for (const b of items) {
      await this.deps.save(b.course, b.date, { seconds: b.seconds, questions: b.questions }).catch((err) => {
        console.warn("Could not save study time:", err);
      });
    }
  }

  start() {
    if (!this.timer) this.timer = setInterval(() => this.tick(), TICK_SECONDS * 1000);
  }

  async stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.flush();
  }
}

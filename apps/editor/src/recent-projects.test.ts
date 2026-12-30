import { describe, expect, it } from "vitest";
import { describeMoment, type RecentProject, showPlace, sortRecent } from "./recent-projects.ts";

const project = (name: string, where: string, openedAt: number): RecentProject => ({
  id: name,
  name,
  where,
  openedAt,
  style: "2d",
  gameType: "empty",
  place: { kind: "zip" },
  isPinned: false,
  isMissing: false,
  isPictureChosen: false,
});

describe("sortRecent", () => {
  const projects = [
    project("Cliff Climber", "D:\\Games\\cliff-climber", 1),
    project("Brick Party", "D:\\Jams\\brick-party", 3),
    project("Desert Gems", "D:\\Games\\desert-gems", 2),
  ];
  const names = (order: "opened" | "name", search = "") =>
    sortRecent(projects, order, search).map(({ name }) => name);

  it("puts the last opened first, or follows the names", () => {
    expect(names("opened")).toEqual(["Brick Party", "Desert Gems", "Cliff Climber"]);
    expect(names("name")).toEqual(["Brick Party", "Cliff Climber", "Desert Gems"]);
  });

  it("keeps the projects that hold every word, in the name or the folder", () => {
    expect(names("name", " games CLIFF ")).toEqual(["Cliff Climber"]);
    expect(names("name", "games")).toEqual(["Cliff Climber", "Desert Gems"]);
    expect(names("name", "robot")).toEqual([]);
  });
});

describe("showPlace", () => {
  it("writes a path as Windows does, without what reorders the text", () => {
    expect(showPlace({ where: "D:\\Games\\one\u202e" })).toBe("D:\\Games\\one\\u202e");
  });
});

describe("describeMoment", () => {
  const now = new Date(2026, 0, 2, 9, 0).getTime();
  it.each([
    [new Date(2026, 0, 2, 0, 5), "Today, 00:05"],
    [new Date(2026, 0, 1, 23, 59), "Yesterday, 23:59"],
    [new Date(2025, 11, 31, 12, 0), "31 December 2025"],
  ])("writes %s as people say it", (moment, text) => {
    expect(describeMoment(moment.getTime(), now)).toBe(text);
  });

  it("leaves the year out within the same one", () => {
    const moment = new Date(2026, 2, 5).getTime();
    expect(describeMoment(moment, new Date(2026, 5, 1).getTime())).toBe("5 March");
  });
});

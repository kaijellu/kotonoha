import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { endpoint } from "../src/api";
import { Japanese, LocaleContext, Pager, StatusPill } from "../src/ui";

describe("language controls", () => {
  it("adds furigana only when enabled", () => {
    const { container, rerender } = render(
      <Japanese text="学校" reading="がっこう" furigana />,
    );
    expect(container.querySelector("ruby rt")).toHaveTextContent("がっこう");
    rerender(<Japanese text="学校" reading="がっこう" />);
    expect(container.querySelector("ruby")).not.toBeInTheDocument();
    expect(screen.getByTestId("japanese-text")).toHaveAttribute("lang", "ja");
  });

  it("translates study status and pagination and changes page", () => {
    const onChange = vi.fn();
    render(
      <LocaleContext.Provider value="en">
        <StatusPill status="due" />
        <Pager page={1} size={10} total={21} onChange={onChange} />
      </LocaleContext.Provider>,
    );
    expect(screen.getByText("Due")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("encodes search without sending default empty filters", () => {
    expect(
      endpoint("/words", { q: "学 校", level: "", favorite: false, page: 2 }),
    ).toBe("/words?q=%E5%AD%A6+%E6%A0%A1&page=2");
  });
});

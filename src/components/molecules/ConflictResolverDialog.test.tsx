import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ConflictResolverDialog } from "./ConflictResolverDialog";

const baseProps = {
  isOpen: true,
  onClose: vi.fn(),
  entityNameBn: "মেঘনা আক্তার",
  fieldLabelBn: "বাংলা নম্বর",
  localVersion: {
    labelBn: "আমার সংস্করণ",
    authorBn: "সহকারী শিক্ষক",
    timestampBn: "১০:০০",
    value: 44,
  },
  remoteVersion: {
    labelBn: "সার্ভার সংস্করণ",
    authorBn: "প্রধান শিক্ষক",
    timestampBn: "১০:০৫",
    value: 48,
  },
  onResolve: vi.fn(),
};

describe("ConflictResolverDialog", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders nothing when closed", () => {
    const { container } = render(
      <ConflictResolverDialog {...baseProps} isOpen={false} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("allows selecting local or remote version via click and keyboard and resolves", () => {
    const onResolve = vi.fn();
    render(<ConflictResolverDialog {...baseProps} onResolve={onResolve} />);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");

    const radios = screen.getAllByRole("radio");
    const firstRadio = radios[0];
    const secondRadio = radios[1];
    if (!firstRadio || !secondRadio) throw new Error("Expected radio buttons");
    expect(firstRadio).toHaveAttribute("aria-checked", "true");
    expect(secondRadio).toHaveAttribute("aria-checked", "false");

    // Keyboard ArrowRight switches selection to remote
    fireEvent.keyDown(firstRadio, { key: "ArrowRight" });
    expect(secondRadio).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("button", { name: "সার্ভার কপি রাখুন" }));
    expect(onResolve).toHaveBeenCalledWith("remote");
  });

  it("dismisses when Escape key is pressed or cancel button is clicked", () => {
    const onClose = vi.fn();
    render(<ConflictResolverDialog {...baseProps} onClose={onClose} />);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "পরে সিদ্ধান্ত নিন" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

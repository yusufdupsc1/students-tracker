import { useState } from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { StudentFormModal, type FormState } from "./StudentFormModal";

function ModalHarness() {
  const [form, setForm] = useState<FormState>({
    id: null,
    classId: 1,
    roll: "1",
    name: "",
    guardian: "",
    village: "",
    attendance: "",
    marks: {},
    section: "",
    gender: "",
    dob: "",
    phone: "",
    bloodGroup: "",
    religion: "",
    address: "",
    group: "",
    specialNeeds: false,
    photoUrl: "",
  });

  return (
    <StudentFormModal
      form={form}
      setForm={setForm}
      active={[{ name: "বাংলা", fullMarks: 50 }]}
      onClose={() => {}}
      onSave={() => {}}
      error=""
    />
  );
}

describe("StudentFormModal", () => {
  afterEach(() => {
    cleanup();
  });

  it("keeps focus on the active input when typing even with inline onClose", () => {
    render(<ModalHarness />);
    const nameInput = screen.getByPlaceholderText("যেমন: মোঃ রহিম হাসান");
    nameInput.focus();
    expect(document.activeElement).toBe(nameInput);

    fireEvent.change(nameInput, { target: { value: "র" } });
    expect(document.activeElement).toBe(nameInput);

    fireEvent.change(nameInput, { target: { value: "রহিম" } });
    expect(document.activeElement).toBe(nameInput);
  });
});

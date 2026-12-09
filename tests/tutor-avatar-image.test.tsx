// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import TutorAvatarImage from "../src/components/TutorAvatarImage";
import { TUTOR_PERSONAS } from "../src/data/personas";

const edwin = TUTOR_PERSONAS.find((persona) => persona.id === "edwin");
if (!edwin) throw new Error("Missing Edwin persona");

afterEach(cleanup);

describe("TutorAvatarImage", () => {
  it("renders the persona portrait", () => {
    render(
      <TutorAvatarImage
        persona={edwin}
        avatarState="idle"
        outputLevel={0}
        micLevel={0}
      />
    );

    const image = screen.getByRole("img", { name: "Edwin Quintero, avatar" });
    expect(image.getAttribute("src")).toBe("/avatars/edwin.webp");
  });

  it("reacts to the speaking level", () => {
    const { container } = render(
      <TutorAvatarImage
        persona={edwin}
        avatarState="speaking"
        outputLevel={0.8}
        micLevel={0}
      />
    );

    const motion = container.querySelector<HTMLElement>("[data-avatar-motion]");
    expect(motion?.style.transform).toContain("scale(1.0144");
  });
});

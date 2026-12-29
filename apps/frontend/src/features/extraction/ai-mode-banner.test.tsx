import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { json, renderApp, resetApp, stubApi } from "@/test-utils";

const TEXT = "Demo AI adapter – not live AWS";

const provider = (mode: string) =>
  stubApi({ "/extraction/provider": () => json(200, { data: { mode } }) });

afterEach(resetApp);

describe("AI mode banner", () => {
  it("warns when the demo adapter is in use", async () => {
    provider("DEMO");
    renderApp("/profile", []);
    expect(
      await screen.findByText(TEXT, {}, { timeout: 10_000 }),
    ).toBeDefined();
  });

  it.each(["LIVE", "UNKNOWN"])("says nothing for %s", async (mode) => {
    const fetchMock = provider(mode);
    renderApp("/profile", []);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled(), {
      timeout: 10_000,
    });
    expect(screen.queryByText(TEXT)).toBeNull();
  });
});

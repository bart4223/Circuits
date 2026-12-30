// Offers files for saving: through the artifact where there is one, else as a download.
type Downloads = { save(request: { filename: string; data: string }): Promise<unknown> };
type Claude = { use?: (name: string) => Promise<unknown> };

/** Returns whether the file was saved; the viewer may decline. */
export async function saveText(filename: string, data: string): Promise<boolean> {
  const claude = (window as { claude?: Claude }).claude;
  const target = typeof claude?.use === "function" ? ((await claude.use("downloads")) as Downloads | null) : null;
  if (target) {
    try {
      await target.save({ filename, data });
      return true;
    } catch (error) {
      if ((error as { code?: string }).code === "declined") return false;
      throw new Error(`Saving failed: ${(error as Error).message}`);
    }
  }
  const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

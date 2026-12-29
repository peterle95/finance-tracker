import { stat } from "node:fs/promises";
import { resolve } from "node:path";

if (process.platform === "win32") {
  const { build, Platform } = await import("electron-builder");
  let executable;
  await build({
    targets: Platform.WINDOWS.createTarget("dir"),
    publish: "never",
    config: {
      afterPack({ appOutDir, packager }) {
        executable = resolve(appOutDir, `${packager.appInfo.productFilename}.exe`);
      }
    }
  });
  if (!executable || !(await stat(executable)).isFile()) {
    throw new Error("Windows build did not produce the application executable.");
  }
  console.log(executable);
}

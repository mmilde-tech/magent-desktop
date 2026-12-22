import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";

type Status = {
  bridgeOk: boolean;
  pythonPath: string;
  packaged: boolean;
  runtimeReady: boolean;
};

export function SetupBanner() {
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    const check = () => window.magentDesktop.getSetupStatus().then(setStatus);
    check();
    const t = setInterval(check, 4000);
    return () => clearInterval(t);
  }, []);

  if (!status) return null;
  if (status.bridgeOk && status.runtimeReady) return null;

  return (
    <Alert variant="warning" className="mx-6 mt-4">
      <AlertTitle>Setup needed</AlertTitle>
      <AlertDescription>
        <p>
          {status.packaged
            ? "Bundled Python runtime missing — run powershell -ExecutionPolicy Bypass -File scripts\\bootstrap-runtime.ps1 before packaging, or install Python."
            : "Bridge not responding — run powershell -ExecutionPolicy Bypass -File scripts\\setup.ps1 and ensure llama-server is up."}
        </p>
        <p className="mt-1 font-mono text-xs text-muted-foreground">Python: {status.pythonPath}</p>
      </AlertDescription>
    </Alert>
  );
}
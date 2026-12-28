/// <reference types="vite/client" />

interface MagentDesktopApi {
  pickWorkspace: () => Promise<string | null>;
  pickImage: () => Promise<string | null>;
  ensureBridge: () => Promise<boolean>;
  getBridgeUrl: () => Promise<string>;
  getBridgeHttp: () => Promise<string>;
  getBridgeToken: () => Promise<string>;
  openExternal: (url: string) => Promise<void>;
  /** Open a folder in the OS file manager; resolves to "" or an error message. */
  openFolder: (folder: string) => Promise<string>;
  defaultWorkspace: () => Promise<string>;
  getSetupStatus: () => Promise<{
    bridgeOk: boolean;
    pythonPath: string;
    packaged: boolean;
    runtimeReady: boolean;
  }>;
}

interface Window {
  magentDesktop: MagentDesktopApi;
}
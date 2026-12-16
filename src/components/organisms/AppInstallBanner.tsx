import { useInstallPrompt } from "../../hooks/useInstallPrompt";
import { InstallPromptCard } from "../molecules/InstallPromptCard";

/**
 * Connected PWA installation prompt organism wiring useInstallPrompt to InstallPromptCard.
 */
export function AppInstallBanner() {
  const { visible, install, dismiss } = useInstallPrompt();
  return (
    <InstallPromptCard
      visible={visible}
      onInstall={() => {
        void install();
      }}
      onDismiss={dismiss}
    />
  );
}

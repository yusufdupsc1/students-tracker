import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import {
  OfflineBanner,
  type OfflineBannerProps,
} from "../molecules/OfflineBanner";

export type OfflineStatusBannerProps = Omit<
  OfflineBannerProps,
  "isOffline" | "justReconnected" | "dismissed" | "onDismiss"
>;

/**
 * Connected organism pairing browser online status hooks with the OfflineBanner molecule.
 */
export function OfflineStatusBanner(props: OfflineStatusBannerProps) {
  const online = useOnlineStatus();

  return (
    <OfflineBanner
      {...props}
      isOffline={online.isOffline}
      justReconnected={online.justReconnected}
      dismissed={online.dismissed}
      onDismiss={online.dismiss}
    />
  );
}

import { useState } from "react";
import {
  SMS_PROVIDERS,
  type SmsGatewayConfig,
  type SmsProviderId,
} from "../../lib/smsGateway";
import { Button, CheckIcon, EyeIcon, EyeOffIcon, KeyIcon } from "../atoms";

export interface SmsApiSettingsPanelProps {
  readonly config: SmsGatewayConfig;
  readonly configSavedNotice: boolean;
  readonly onChange: (
    updater: (prev: SmsGatewayConfig) => SmsGatewayConfig,
  ) => void;
  readonly onSave: () => void;
  readonly onClear: () => void;
}

export function SmsApiSettingsPanel({
  config,
  configSavedNotice,
  onChange,
  onSave,
  onClear,
}: SmsApiSettingsPanelProps) {
  const [showApiKey, setShowApiKey] = useState(false);
  const activeProviderMeta =
    SMS_PROVIDERS.find((p) => p.id === config.provider) ?? SMS_PROVIDERS[0]!;

  return (
    <div className="rounded-xl border border-border bg-surface-raised p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyIcon size={15} className="text-accent shrink-0" />
          <h3 className="text-sm font-heading font-bold text-text-primary">
            SMS API কনফিগারেশন (একবার সেট করলেই চালু)
          </h3>
        </div>
        {configSavedNotice && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
            <CheckIcon size={13} /> সংরক্ষিত
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-text-secondary mb-1">
            SMS প্রোভাইডার
          </span>
          <select
            aria-label="SMS প্রোভাইডার"
            value={config.provider}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                provider: e.target.value as SmsProviderId,
              }))
            }
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-11 text-sm text-text-primary focus:border-accent focus:outline-none"
          >
            {SMS_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-text-secondary mb-1">
            Sender ID / SID
          </span>
          <input
            type="text"
            value={config.senderId}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, senderId: e.target.value }))
            }
            placeholder={activeProviderMeta.senderIdPlaceholder}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-11 text-sm text-text-primary focus:border-accent focus:outline-none"
          />
        </label>
      </div>

      <div>
        <label
          htmlFor="sms-api-key-input"
          className="block text-xs font-semibold text-text-secondary mb-1"
        >
          API Key / Token
        </label>
        <div className="relative flex items-center">
          <input
            id="sms-api-key-input"
            type={showApiKey ? "text" : "password"}
            value={config.apiKey}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, apiKey: e.target.value }))
            }
            placeholder="আপনার SMS গেটওয়ে API Key এখানে পেস্ট করুন"
            className="w-full rounded-xl border border-border bg-surface pl-3 pr-12 py-2 min-h-11 text-sm text-text-primary focus:border-accent focus:outline-none font-mono"
          />
          <button
            type="button"
            onClick={() => setShowApiKey((v) => !v)}
            aria-label={showApiKey ? "API কী লুকান" : "API কী দেখুন"}
            className="absolute right-1 min-w-10 min-h-10 flex items-center justify-center rounded-lg text-text-secondary hover:bg-bg-secondary"
          >
            {showApiKey ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
          </button>
        </div>
      </div>

      {config.provider === "custom" && (
        <label className="block">
          <span className="block text-xs font-semibold text-text-secondary mb-1">
            কাস্টম গেটওয়ে Endpoint URL
          </span>
          <input
            type="url"
            value={config.customEndpoint}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                customEndpoint: e.target.value,
              }))
            }
            placeholder="https://your-gateway.example.com/api/send-sms"
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-11 text-sm text-text-primary focus:border-accent focus:outline-none font-mono"
          />
        </label>
      )}

      <p className="text-xs text-text-secondary">
        {activeProviderMeta.helperText}। API Key শুধুমাত্র আপনার এই ডিভাইসের
        ব্রাউজারে নিরাপদে সংরক্ষিত থাকে।
      </p>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <Button variant="secondary" size="sm" onClick={onClear}>
          মুছুন
        </Button>
        <Button variant="primary" size="sm" onClick={onSave}>
          API কী সংরক্ষণ করুন
        </Button>
      </div>
    </div>
  );
}

import type { Meta, StoryObj } from "@storybook/react";
import {
  AlertCircleIcon,
  AwardIcon,
  CalendarIcon,
  CheckCircleIcon,
  CheckIcon,
  DashboardIcon,
  DataEntryIcon,
  DownloadIcon,
  PrinterIcon,
  ReportCardIcon,
  RosterIcon,
  SaveIcon,
  SearchIcon,
  SettingsIcon,
  ShieldCheckIcon,
  SkillGapIcon,
  SparklesIcon,
  TrashIcon,
  TrophyIcon,
  WhatsAppIcon,
} from "./Icons";

const meta: Meta = {
  title: "Atoms/Icons",
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj;

const GALLERY = [
  { name: "ড্যাশবোর্ড", Icon: DashboardIcon },
  { name: "শ্রেণি তালিকা", Icon: RosterIcon },
  { name: "ফলাফল কার্ড", Icon: ReportCardIcon },
  { name: "অনুসন্ধান", Icon: SearchIcon },
  { name: "স্কিল-গ্যাপ", Icon: SkillGapIcon },
  { name: "এন্ট্রি", Icon: DataEntryIcon },
  { name: "ক্যালেন্ডার", Icon: CalendarIcon },
  { name: "প্রিন্টার", Icon: PrinterIcon },
  { name: "হোয়াটসঅ্যাপ", Icon: WhatsAppIcon },
  { name: "ডাউনলোড", Icon: DownloadIcon },
  { name: "সংরক্ষণ", Icon: SaveIcon },
  { name: "মুছুন", Icon: TrashIcon },
  { name: "সফল", Icon: CheckCircleIcon },
  { name: "সতর্কতা", Icon: AlertCircleIcon },
  { name: "ট্রফি", Icon: TrophyIcon },
  { name: "অ্যাওয়ার্ড", Icon: AwardIcon },
  { name: "স্পার্কেল", Icon: SparklesIcon },
  { name: "সুরক্ষা", Icon: ShieldCheckIcon },
  { name: "সেটিংস", Icon: SettingsIcon },
  { name: "টিক", Icon: CheckIcon },
];

export const IconSystemGallery: Story = {
  render: () => (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
      {GALLERY.map(({ name, Icon }) => (
        <div
          key={name}
          className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl border border-border bg-surface-raised text-text-primary"
        >
          <Icon size={20} />
          <span className="text-caption font-medium">{name}</span>
        </div>
      ))}
    </div>
  ),
};

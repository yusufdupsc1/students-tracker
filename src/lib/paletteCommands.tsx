import type { ReactNode } from "react";
import {
  CalendarIcon,
  DashboardIcon,
  DataEntryIcon,
  ImportIcon,
  ProgressIcon,
  QrIcon,
  ReportCardIcon,
  RosterIcon,
  SearchIcon,
  SettingsIcon,
  SkillGapIcon,
  SparklesIcon,
} from "../components/atoms";

export interface PaletteCommand {
  readonly id: string;
  readonly label: string;
  readonly desc: string;
  readonly path: string;
  readonly icon: ReactNode;
}

export const PALETTE_COMMANDS: readonly PaletteCommand[] = [
  {
    id: "dashboard",
    label: "ড্যাশবোর্ড",
    desc: "অ্যাকাডেমিক ফলাফল ও সারসংক্ষেপ",
    path: "/app",
    icon: <DashboardIcon size={17} />,
  },
  {
    id: "fln-cockpit",
    label: "FLN ককপিট",
    desc: "মৌলিক সাক্ষরতা ও সংখ্যাজ্ঞান পর্যবেক্ষণ",
    path: "/app/fln",
    icon: <SparklesIcon size={17} />,
  },
  {
    id: "roster",
    label: "শ্রেণি তালিকা",
    desc: "Class Roster ও শিক্ষার্থী যোগ",
    path: "/app/roster",
    icon: <RosterIcon size={17} />,
  },
  {
    id: "attendance",
    label: "দৈনিক উপস্থিতি",
    desc: "শ্রেণিভিত্তিক দৈনিক হাজিরা গ্রহণ",
    path: "/app/attendance",
    icon: <CalendarIcon size={17} />,
  },
  {
    id: "skill-gap",
    label: "স্কিল-গ্যাপ হিটম্যাপ",
    desc: "মাইক্রো-দক্ষতা ও রিমিডিয়াল",
    path: "/app/skill-gap",
    icon: <SkillGapIcon size={17} />,
  },
  {
    id: "fln-entry",
    label: "FLN ১০-দক্ষতা রুব্রিক এন্ট্রি",
    desc: "বাংলা, গণিত ও ইংরেজি ১০টি দক্ষতা এন্ট্রি",
    path: "/app/fln-entry",
    icon: <DataEntryIcon size={17} />,
  },
  {
    id: "data-entry",
    label: "ডেটা এন্ট্রি কনসোল",
    desc: "এন্ট্রি অগ্রগতি ককপিট",
    path: "/app/data-entry",
    icon: <DataEntryIcon size={17} />,
  },
  {
    id: "report",
    label: "ফলাফল কার্ড",
    desc: "A4 প্রিন্ট ও WhatsApp নোটিফিকেশন",
    path: "/app/report-card",
    icon: <ReportCardIcon size={17} />,
  },
  {
    id: "search",
    label: "অনুসন্ধান",
    desc: "নাম/রোল/গ্রাম ফিল্টার",
    path: "/app/search",
    icon: <SearchIcon size={17} />,
  },
  {
    id: "mtr",
    label: "FLN ও MTR ট্র্যাকিং",
    desc: "বেইজলাইন, মিডলাইন ও এন্ডলাইন",
    path: "/app/mtr",
    icon: <ProgressIcon size={17} />,
  },
  {
    id: "qr",
    label: "QR আইডি কার্ড",
    desc: "ডিজিটাল আইডি ও হাজিরা",
    path: "/app/qr-ids",
    icon: <QrIcon size={17} />,
  },
  {
    id: "import",
    label: "স্মার্ট ইমপোর্ট/এক্সপোর্ট",
    desc: ".xlsx .csv .json ব্যাকআপ",
    path: "/app/import",
    icon: <ImportIcon size={17} />,
  },
  {
    id: "settings",
    label: "সিস্টেম সেটিংস",
    desc: "ক্লাস, বিষয় ও গ্রেডিং স্কেল",
    path: "/app/settings",
    icon: <SettingsIcon size={17} />,
  },
];

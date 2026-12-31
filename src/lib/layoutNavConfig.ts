import type { ComponentType } from "react";
import type { Action, ResourceType } from "../auth/policy";
import {
  CalendarIcon,
  DashboardIcon,
  DataEntryIcon,
  EditIcon,
  ImportIcon,
  ProgressIcon,
  QrIcon,
  ReportCardIcon,
  RosterIcon,
  SearchIcon,
  SettingsIcon,
  ShieldCheckIcon,
  SkillGapIcon,
  SparklesIcon,
} from "../components/atoms";

export interface NavItem {
  to: string;
  label: string;
  subtitle?: string;
  icon: ComponentType<{ className?: string }>;
  end?: boolean;
  policy?: { resource: ResourceType; action: Action };
}

export interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

export const ATTENDANCE_NAV_ITEM: NavItem = {
  to: "/app/attendance",
  label: "দৈনিক উপস্থিতি",
  subtitle: "সব শ্রেণির দৈনিক হাজিরা দ্রুত গ্রহণ করুন",
  icon: CalendarIcon,
  policy: { resource: "attendance", action: "read" },
};

export const DAILY_GROUP: NavGroup = {
  id: "daily",
  title: "দৈনন্দিন কার্যক্রম",
  items: [
    { to: "/app", label: "ড্যাশবোর্ড", icon: DashboardIcon, end: true },
    ATTENDANCE_NAV_ITEM,
    {
      to: "/app/data-entry",
      label: "নম্বর এন্ট্রি",
      icon: DataEntryIcon,
      policy: { resource: "marks", action: "update" },
    },
    {
      to: "/app/report-card",
      label: "ফলাফল কার্ড",
      icon: ReportCardIcon,
      policy: { resource: "report_card", action: "read" },
    },
  ],
};

export const STUDENT_GROUP: NavGroup = {
  id: "students",
  title: "শিক্ষার্থী ব্যবস্থাপনা",
  items: [
    {
      to: "/app/roster",
      label: "শ্রেণি তালিকা",
      icon: RosterIcon,
      policy: { resource: "student", action: "read" },
    },
    {
      to: "/app/promotion",
      label: "শ্রেণি পদোন্নতি",
      icon: ReportCardIcon,
      policy: { resource: "student", action: "update" },
    },
    {
      to: "/app/search",
      label: "শিক্ষার্থী অনুসন্ধান",
      icon: SearchIcon,
      policy: { resource: "student", action: "read" },
    },
    {
      to: "/app/qr-ids",
      label: "আইডি ও সনদপত্র",
      icon: QrIcon,
      policy: { resource: "qr_ids", action: "read" },
    },
    {
      to: "/app/stipend-return",
      label: "উপবৃত্তি ও রিটার্ন",
      icon: ReportCardIcon,
      policy: { resource: "attendance", action: "read" },
    },
  ],
};

export const FLN_ANALYTICS_GROUP: NavGroup = {
  id: "analytics",
  title: "FLN ও বিশ্লেষণ",
  items: [
    {
      to: "/app/fln",
      label: "FLN ককপিট",
      icon: SparklesIcon,
      policy: { resource: "fln", action: "read" },
    },
    {
      to: "/app/fln-entry",
      label: "FLN রুব্রিক এন্ট্রি",
      icon: EditIcon,
      policy: { resource: "fln", action: "update" },
    },
    {
      to: "/app/skill-gap",
      label: "স্কিল-গ্যাপ হিটম্যাপ",
      icon: SkillGapIcon,
      policy: { resource: "fln", action: "read" },
    },
    {
      to: "/app/mtr",
      label: "অগ্রগতি ট্র্যাকিং",
      icon: ProgressIcon,
      policy: { resource: "mtr", action: "read" },
    },
  ],
};

export const BASE_SYSTEM_ITEMS: NavItem[] = [
  {
    to: "/app/import",
    label: "ইমপোর্ট ও ব্যাকআপ",
    icon: ImportIcon,
    policy: { resource: "import", action: "import" },
  },
  {
    to: "/app/settings",
    label: "সেটিংস",
    icon: SettingsIcon,
    policy: { resource: "settings", action: "update" },
  },
];

export const ADMIN_SYSTEM_ITEM: NavItem = {
  to: "/app/admin",
  label: "অ্যাডমিন ড্যাশবোর্ড",
  icon: ShieldCheckIcon,
  policy: { resource: "users", action: "manage" },
};

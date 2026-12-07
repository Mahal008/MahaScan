import React from 'react';
import {
  Camera,
  FilePlus,
  Layers,
  Image,
  FileImage,
  FileText,
  Table,
  Presentation,
  AlignLeft,
  FileOutput,
  FileUp,
  FileCheck,
  Sheet,
  MonitorPlay,
  Edit3,
  Stamp,
  Hash,
  LayoutTemplate,
  GitMerge,
  Scissors,
  Grid,
  Minimize2,
  Lock,
  Unlock,
  PenTool,
  EyeOff,
  ScanText,
  BookOpen,
  Columns,
  Images,
  FileCode,
  Wrench,
} from 'lucide-react';

interface ToolIconProps {
  name: string;
  className?: string;
}

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Camera,
  FilePlus,
  Layers,
  Image,
  FileImage,
  FileText,
  Table,
  Presentation,
  AlignLeft,
  FileOutput,
  FileUp,
  FileCheck,
  Sheet,
  MonitorPlay,
  Edit3,
  Stamp,
  Hash,
  LayoutTemplate,
  GitMerge,
  Scissors,
  Grid,
  Minimize2,
  Lock,
  Unlock,
  PenTool,
  EyeOff,
  ScanText,
  BookOpen,
  Columns,
  Images,
  FileCode,
};

export const ToolIcon: React.FC<ToolIconProps> = ({ name, className = 'w-6 h-6' }) => {
  const IconComponent = ICON_MAP[name] || Wrench;
  return <IconComponent className={className} />;
};

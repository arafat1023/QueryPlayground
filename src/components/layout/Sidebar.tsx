import { SchemaExplorer } from '@/components/schema/SchemaExplorer';
import { QueryHistory } from '@/components/sidebar/QueryHistory';
import { SavedQueries } from '@/components/sidebar/SavedQueries';
import { LearningSidebar } from '@/components/learn/LearningSidebar';
import { useLearnStore } from '@/store/learnStore';

interface SidebarProps {
  onResetToDefault?: () => void;
}

export function Sidebar({ onResetToDefault }: SidebarProps) {
  const isLearning = useLearnStore((s) => s.isActive);

  return (
    <aside className="h-full flex flex-col bg-white dark:bg-gray-900 overflow-hidden" role="complementary" aria-label="Sidebar">
      {/* Learning Paths Section */}
      <LearningSidebar />

      {/* Schema Explorer Section */}
      <div className="flex-1 flex flex-col min-h-0">
        <SchemaExplorer onResetToDefault={onResetToDefault} />
      </div>

      {/* Saved Queries Section */}
      <SavedQueries defaultCollapsed={isLearning} />

      {/* Query History Section */}
      <QueryHistory defaultCollapsed={isLearning} />
    </aside>
  );
}

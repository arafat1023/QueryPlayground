import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { DatabaseMode } from '@/types/editor';

export type Theme = 'light' | 'dark';

interface PanelSizes {
  sidebar: number;
  editor: number;
}

interface UIState {
  // Theme
  theme: Theme;

  // Active database
  activeDatabase: DatabaseMode;

  // Active table/collection (for export functionality)
  activeTable: string | null;
  activeCollection: string | null;

  // Panel sizes (percentages)
  panelSizes: PanelSizes;

  // Sidebar collapsed state (for mobile)
  sidebarCollapsed: boolean;

  // AI panel state (desktop layout coordination; not persisted)
  aiPanelOpen: boolean;

  // Actions
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setActiveDatabase: (db: DatabaseMode) => void;
  setActiveTable: (table: string | null) => void;
  setActiveCollection: (collection: string | null) => void;
  setPanelSizes: (sizes: Partial<PanelSizes>) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setAIPanelOpen: (open: boolean) => void;
}

const DEFAULT_PANEL_SIZES: PanelSizes = {
  sidebar: 20, // 20% of horizontal space
  editor: 60, // 60% of vertical space (results gets 40%)
};

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      // Initial state
      theme: 'light',
      activeDatabase: 'postgresql',
      activeTable: null,
      activeCollection: null,
      panelSizes: DEFAULT_PANEL_SIZES,
      sidebarCollapsed: false,
      aiPanelOpen: false,

      // Set theme
      setTheme: (theme: Theme) => {
        set({ theme });
        // Update document class for CSS variables
        if (theme === 'dark') {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
      },

      // Toggle theme
      toggleTheme: () => {
        const newTheme = get().theme === 'light' ? 'dark' : 'light';
        get().setTheme(newTheme);
      },

      // Set active database
      setActiveDatabase: (db: DatabaseMode) => {
        set({ activeDatabase: db });
      },

      // Set active table
      setActiveTable: (table: string | null) => {
        set({ activeTable: table, activeCollection: null });
      },

      // Set active collection
      setActiveCollection: (collection: string | null) => {
        set({ activeCollection: collection, activeTable: null });
      },

      // Set panel sizes
      setPanelSizes: (sizes: Partial<PanelSizes>) => {
        set({
          panelSizes: { ...get().panelSizes, ...sizes },
        });
      },

      // Set sidebar collapsed state
      setSidebarCollapsed: (collapsed: boolean) => {
        set({ sidebarCollapsed: collapsed });
      },

      // Toggle sidebar
      toggleSidebar: () => {
        set({ sidebarCollapsed: !get().sidebarCollapsed });
      },

      // Set AI panel open state
      setAIPanelOpen: (open: boolean) => {
        set({ aiPanelOpen: open });
      },
    }),
    {
      name: 'qp_ui',
      partialize: (state) => ({
        theme: state.theme,
        activeDatabase: state.activeDatabase,
        activeTable: state.activeTable,
        activeCollection: state.activeCollection,
        panelSizes: state.panelSizes,
        sidebarCollapsed: state.sidebarCollapsed,
      }),
      onRehydrateStorage: () => (state) => {
        // Apply theme on rehydration
        if (state?.theme === 'dark') {
          document.documentElement.classList.add('dark');
        }
      },
    }
  )
);

import React from 'react';
import { WorkspaceHeader } from './components/WorkspaceHeader';
import { HomeSummarySection } from './components/HomeSummarySection';
import './dashboard.css';

export const DashboardPage: React.FC = () => {
  return (
    <div className="dashboard-page">
      {/* 1. Header with Overview Title & Local Isolation Badge */}
      <WorkspaceHeader />

      {/* 2. Personal Space Briefing Summary & Quick Tools 2x2 */}
      <HomeSummarySection />
    </div>
  );
};

export default DashboardPage;

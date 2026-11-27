import type { Metadata } from 'next';
import './globals.css';
import { WorkspaceProvider } from '../hooks/useWorkspace';
import { RoleProvider } from '../hooks/useRole';
import { AppShell } from '../components/layout/app-shell';

export const metadata: Metadata = {
  title: 'BizPilot AI — Business Management Assistant',
  description: 'Commercial decision-support SaaS for small businesses',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans antialiased">
        <WorkspaceProvider>
          <RoleProvider>
            <AppShell>{children}</AppShell>
          </RoleProvider>
        </WorkspaceProvider>
      </body>
    </html>
  );
}

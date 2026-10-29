import { AgentsWorkspace } from "@/features/agent-studio/components/agents-workspace/agents-workspace";

export default function AgentsLayout({ children }: { children: React.ReactNode }) {
  return <AgentsWorkspace>{children}</AgentsWorkspace>;
}

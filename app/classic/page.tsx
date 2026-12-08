import { ChatInterface } from '@/components/chat/ChatInterface';

export default function HomePage() {
  return (
    <main style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <ChatInterface />
    </main>
  );
}

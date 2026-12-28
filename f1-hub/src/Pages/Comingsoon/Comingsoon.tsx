interface ComingSoonProps {
  title: string;
}

function ComingSoon({ title }: ComingSoonProps) {
  return (
    <div style={{ padding: '64px 0', textAlign: 'center' }}>
      <h2>{title}</h2>
      <p>Yeh section aane wale phases mein banega.</p>
    </div>
  );
}

export default ComingSoon;
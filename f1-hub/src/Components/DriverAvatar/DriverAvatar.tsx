interface DriverAvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

function DriverAvatar({ name, size = 'md' }: DriverAvatarProps) {
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2);

  return <div className={`avatar avatar-${size}`}>{initials}</div>;
}

export default DriverAvatar;
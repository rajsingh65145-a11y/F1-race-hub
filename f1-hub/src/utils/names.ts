// "George Russell" -> "George"
export function getFirstName(fullName: string): string {
  return fullName.split(' ')[0];
}

// "George Russell" -> "Russell"
export function getLastName(fullName: string): string {
  const parts = fullName.split(' ');
  return parts[parts.length - 1];
}

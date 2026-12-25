// Supabase joins array values with commas without quoting them. Keep even
// "Last, First" and names containing quotes or backslashes in one element.
export function authorArrayLiteral(author: string): string {
  return `{"${author.replace(/["\\]/g, "\\$&")}"}`;
}

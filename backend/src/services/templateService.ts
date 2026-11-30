export interface TemplateVariables {
  firstName?: string;
  lastName?: string;
  email?: string;
  company?: string;
  title?: string;
}

export function renderTemplate(template: string, vars: TemplateVariables): string {
  const map: Record<string, string> = {
    firstName: vars.firstName || '',
    lastName: vars.lastName || '',
    email: vars.email || '',
    company: vars.company || '',
    title: vars.title || '',
  };

  return template.replace(/\{\{\s*(firstName|lastName|email|company|title)\s*\}\}/g, (_, key: string) => {
    return map[key] ?? '';
  });
}

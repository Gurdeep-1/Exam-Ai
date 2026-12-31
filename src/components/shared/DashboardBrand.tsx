import { useEffect, useState } from 'react';
import { settingsService, type Branding } from '../../services/settingsService';

export function DashboardBrand({ collapsed, student }: { collapsed?: boolean; student?: boolean }) {
  const [brand, setBrand] = useState<Branding>();
  useEffect(() => {
    let version = 0;
    function load() {
      const request = ++version;
      settingsService.getBranding().then(data => {
        if (request === version) setBrand(data);
      }).catch(() => { /* Keep the default brand when unavailable. */ });
    }
    load();
    window.addEventListener('examai:branding', load);
    return () => {
      version++;
      window.removeEventListener('examai:branding', load);
    };
  }, []);
  const name = brand?.institutionName.trim() || 'ExamAI';
  return <>
    {brand?.institutionLogo
      ? <img src={brand.institutionLogo} className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain" alt="" />
      : <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-blue-600 to-sky-500 font-sora text-sm font-black text-white">{name[0]}</span>}
    {!collapsed && <span title={name} className={`truncate font-sora font-semibold ${student ? 'hidden max-w-36 lg:block' : ''}`}>{name}</span>}
  </>;
}

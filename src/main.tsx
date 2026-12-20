// O painel novo é a tela padrão; o ZapFlow original continua em /legado enquanto a migração termina.
if (window.location.pathname.startsWith('/legado')) void import('./principal');
else void import('./oficina/entrada');

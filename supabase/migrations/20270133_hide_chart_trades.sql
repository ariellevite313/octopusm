-- Paramètre : ne pas montrer mes trades sur les graphiques (bulles avec photo et nom)
alter table wallets add column if not exists hide_chart_trades boolean not null default false;

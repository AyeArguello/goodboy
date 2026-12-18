# Precios orientativos y señas editables desde el panel admin

Documentación técnica y operativa de la funcionalidad que permite a la dueña configurar los **precios orientativos** y los **montos de seña** por tamaño (`pequeno`, `mediano`, `grande`) desde `/admin/precios`.

---

## 1. Decisiones funcionales implementadas

1. **Tres modos de visualización por tamaño** (con estilo `ARS` consistente con la landing):
   - **Precio fijo (`fixed`)**: `ARS 30.000`
   - **Rango (`range`)**: `ARS 30.000–40.000`
   - **Desde (`from`)**: `Desde ARS 30.000`
2. **Seña editable por tamaño con sugerencia del 50%**:
   - Cada tamaño tiene su campo de seña (`deposit_ars`), editable manualmente.
   - El panel ofrece un botón rápido **"Usar 50% (ARS XX.XXX)"** calculado sobre el precio base (`min_price_ars`).
   - Al guardar, la migración sincroniza automáticamente `business_settings.deposit_amounts_ars` en la misma transacción SQL, de modo que los flujos existentes de reserva, confirmación de seña, comprobantes, WhatsApp, correos y textos legales reflejan los montos actualizados.
3. **Ubicación en el panel admin**:
   - Sección dedicada **`Precios`** (`/admin/precios`), visible en el menú lateral en escritorio y dentro de **Más** (`/admin/mas`) en móvil.

---

## 2. Esquema de base de datos y migración

Archivo de migración: [`supabase/migrations/20261218184054_service_prices_admin.sql`](../supabase/migrations/20261218184054_service_prices_admin.sql)

### Objetos creados

- **Enum `price_display_mode`**: `'fixed' | 'range' | 'from'`.
- **Tabla `service_prices`**:
  - `size_bucket` (`size_bucket` PK): `pequeno`, `mediano`, `grande`.
  - `display_mode` (`price_display_mode`, default `'range'`).
  - `min_price_ars` (`int`, `> 0` y `<= 10.000.000`).
  - `max_price_ars` (`int`, nullable): obligatorio y `> min_price_ars` cuando `display_mode = 'range'`; `NULL` cuando `display_mode` es `'fixed'` o `'from'` (enforced por `service_prices_mode_bounds`).
  - `deposit_ars` (`int`, `> 0` y `<= 10.000.000`).
  - `updated_at` (`timestamptz`).
- **Seed inicial aditivo (`on conflict do nothing`)**:
  - `pequeno`: rango `30000–40000`, seña tomada de `business_settings.deposit_amounts_ars` (fallback `15000`).
  - `mediano`: rango `40000–50000`, seña tomada de `business_settings.deposit_amounts_ars` (fallback `20000`).
  - `grande`: rango `60000–70000`, seña tomada de `business_settings.deposit_amounts_ars` (fallback `30000`).
- **Seguridad (RLS y permisos)**:
  - `service_prices` tiene RLS habilitado con política `service_prices_public_read` (`SELECT` público para `anon` y `authenticated`).
  - `INSERT`/`UPDATE`/`DELETE` directos están revocados para `public`, `anon` y `authenticated`.
- **RPC transaccional `admin_update_service_prices(p_items jsonb)`**:
  - `SECURITY DEFINER`, `set search_path = public`, ejecutable solo por `authenticated`.
  - Verifica `is_admin()`; si no, lanza `NOT_AUTHORIZED`.
  - Valida que el payload sea un arreglo con los 3 tamaños sin duplicados y montos válidos.
  - Actualiza las 3 filas de `service_prices` y sincroniza `business_settings.deposit_amounts_ars` dentro de la misma transacción.

---

## 3. Archivos creados y modificados

| Capa                     | Archivo                                                                                                                                                                                                                                                        | Descripción                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Migración SQL            | `supabase/migrations/20261218184054_service_prices_admin.sql`                                                                                                                                                                                                  | Enum, tabla `service_prices`, RLS, seed inicial y RPC `admin_update_service_prices`.                           |
| Dominio                  | `lib/domain/pricing.ts`                                                                                                                                                                                                                                        | Tipos, defaults, formateadores (`ARS`, `Desde ARS`, JSON-LD, regla de seña), cálculo del 50% y validación Zod. |
| Acceso a datos           | `lib/data/pricing.ts`                                                                                                                                                                                                                                          | `getPublicPricing()` con cliente público y fallback seguro a defaults si Supabase no está disponible.          |
| Panel Admin              | `app/admin/(app)/precios/page.tsx`                                                                                                                                                                                                                             | Página server (`force-dynamic`) que carga los precios actuales.                                                |
| Panel Admin              | `app/admin/(app)/precios/actions.ts`                                                                                                                                                                                                                           | Server Action `saveServicePrices` con chequeo `getAdminSession()`, validación Zod, RPC y `revalidatePath`.     |
| Panel Admin              | `components/admin/PricingManager.tsx`                                                                                                                                                                                                                          | Formulario por tamaño con selector de modo, vista previa en vivo y botón "Usar 50%".                           |
| Navegación Admin         | `components/admin/AdminShell.tsx`, `app/admin/(app)/mas/page.tsx`                                                                                                                                                                                              | Enlace a `/admin/precios` en escritorio y móvil.                                                               |
| Landing & SEO            | `app/page.tsx`, `components/landing/Pricing.tsx`, `HowItWorks.tsx`, `Faq.tsx`, `lib/content/landing.ts`, `lib/seo/jsonld.ts`                                                                                                                                   | Renderizado dinámico de precios orientativos, regla de seña y JSON-LD `priceRange`.                            |
| Turnero, Ficha & Legales | `app/turnos/page.tsx`, `components/turnero/*`, `app/admin/(app)/solicitudes/[id]/page.tsx`, `components/admin/AppointmentDetail.tsx`, `lib/domain/whatsapp.ts`, `lib/notifications/dispatch.ts`, `app/privacidad/page.tsx`, `app/terminos-de-reserva/page.tsx` | Sincronización de montos de seña y precio orientativo en todo el flujo.                                        |
| Tests                    | `lib/domain/pricing.test.ts`, `components/admin/PricingManager.test.tsx`, `supabase/tests/pricing.integration.test.ts`                                                                                                                                         | Pruebas unitarias, de UI y de integración contra Supabase local (RLS + RPC + sincronización de señas).         |

---

## 4. Cómo aplicar la migración en local y en producción

No se requiere ninguna variable de entorno nueva ni configuración adicional en Netlify.

### En local (Docker + Supabase CLI v2)

```powershell
# Si el stack local ya está corriendo:
npx -y supabase@2.120.0 migration up --local

# O si preferís recrear la base local desde cero con todas las migraciones + seed:
npx -y supabase@2.120.0 db reset
```

### En producción (Supabase hosted)

Antes o al momento del deploy en Netlify:

```powershell
# 1. Verificar que el proyecto remoto está enlazado (supabase/.temp/project-ref)
npx -y supabase@2.120.0 migration list

# 2. Aplicar la migración aditiva en producción (revisar el preview antes de confirmar)
npx -y supabase@2.120.0 db push
```

La migración es estrictamente aditiva (no elimina ni altera destructivamente columnas o datos existentes) y conserva cualquier monto previo de `business_settings.deposit_amounts_ars`.

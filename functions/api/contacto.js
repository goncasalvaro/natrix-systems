const limits = { nombre: 100, telefono: 30, correo: 200, mensaje: 1500 };

function json(data, status) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function onRequestPost({ request, env }) {
  const requestUrl = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (origin && origin !== requestUrl.origin) {
    return json({ error: 'Solicitud no permitida.' }, 403);
  }

  const mediaType = request.headers.get('Content-Type')?.split(';', 1)[0].trim();
  if (mediaType !== 'multipart/form-data' && mediaType !== 'application/x-www-form-urlencoded') {
    return json({ error: 'Formato de formulario no válido.' }, 415);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: 'No se pudo leer el formulario.' }, 400);
  }

  const values = {};
  for (const [field, maximum] of Object.entries(limits)) {
    const entry = form.get(field);
    const value = typeof entry === 'string' ? entry.trim() : '';
    if (!value || value.length > maximum) {
      return json({ error: 'Revisa que todos los campos estén completos y dentro del límite.' }, 400);
    }
    values[field] = value;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.correo)) {
    return json({ error: 'Introduce un correo electrónico válido.' }, 400);
  }
  if (!/^\+?[\d\s().-]+$/.test(values.telefono) || values.telefono.replace(/\D/g, '').length < 5) {
    return json({ error: 'Introduce un número de teléfono válido.' }, 400);
  }

  if (env.CONTACT_PREVIEW === 'true' && ['localhost', '127.0.0.1'].includes(requestUrl.hostname)) {
    return json({ preview: true }, 200);
  }
  if (!env.RESEND_API_KEY || !env.CONTACT_FROM || !env.CONTACT_TO) {
    return json({ error: 'El envío aún no está configurado. Puedes escribirnos al correo de Contacto.' }, 503);
  }

  try {
    const mail = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.CONTACT_FROM,
        to: [env.CONTACT_TO],
        reply_to: values.correo,
        subject: 'Nueva consulta para Natrix Systems',
        text: [
          `Nombre: ${values.nombre}`,
          `Teléfono: ${values.telefono}`,
          `Correo: ${values.correo}`,
          '',
          values.mensaje,
        ].join('\n'),
      }),
    });
    if (mail.ok) return json({ sent: true }, 200);
  } catch {
    // Conserva los datos en el formulario para que el visitante pueda reintentarlo.
  }

  return json({ error: 'No se pudo enviar el mensaje. Inténtalo de nuevo o usa el correo de Contacto.' }, 502);
}

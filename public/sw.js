self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  if (!event.data) {
    return;
  }

  let payload = {
    title: "Privado",
    body: "Tenés un mensaje nuevo",
    url: "/chat",
    conversationId: "",
    tag: "privado-message",
  };

  try {
    const parsed = event.data.json();
    payload = {
      title: typeof parsed.title === "string" && parsed.title ? parsed.title : payload.title,
      body: typeof parsed.body === "string" && parsed.body ? parsed.body : payload.body,
      url: typeof parsed.url === "string" && parsed.url.startsWith("/") ? parsed.url : "/chat",
      conversationId: typeof parsed.conversationId === "string" ? parsed.conversationId : "",
      tag: typeof parsed.tag === "string" && parsed.tag ? parsed.tag : payload.tag,
    };
  } catch {
    const text = event.data.text();
    if (text) {
      payload.body = text;
    }
  }

  event.waitUntil(
    (async () => {
      const targetUrl = new URL(payload.url, self.location.origin);
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      // Avoid interrupting the user if they are actively focused in this exact chat
      const isViewingSameChat = windowClients.some((client) => {
        if (!client.focused) return false;
        try {
          const clientUrl = new URL(client.url);
          return (
            clientUrl.origin === self.location.origin &&
            clientUrl.pathname === targetUrl.pathname
          );
        } catch {
          return false;
        }
      });

      if (isViewingSameChat) {
        return;
      }

      await self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        tag: payload.conversationId ? `chat-${payload.conversationId}` : payload.tag,
        renotify: true,
        data: {
          url: payload.url,
        },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/chat";

  const safePath = rawUrl.startsWith("/") ? rawUrl : "/chat";
  const targetUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if (
          client.url.startsWith(self.location.origin) &&
          "focus" in client
        ) {
          if (client.url !== targetUrl && "navigate" in client) {
            try {
              await client.navigate(targetUrl);
            } catch {
              // Fallback to focusing current window if navigate fails
            }
          }
          await client.focus();
          return;
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })(),
  );
});

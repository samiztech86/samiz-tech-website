import { MessageCircle } from "lucide-react";

export default function WhatsAppButton({
  label = "WhatsApp",
  message = "Hello Samiz Tech, I would like to discuss a project.",
  className = "",
}: {
  label?: string;
  message?: string;
  className?: string;
}) {
  const url = `https://wa.me/2348155721739?text=${encodeURIComponent(message)}`;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-2 transition ${className}`}
    >
      <MessageCircle aria-hidden="true" size={17} />
      <span>{label}</span>
    </a>
  );
}

import { sendMail } from "./mailer.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const wrap = (inner) =>
  `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#111">` +
  `<h2 style="color:#e11d48;margin:0 0 12px">Lovely Poison</h2>${inner}` +
  `<p style="color:#777;font-size:12px;margin-top:24px">If this wasn't you, you can safely ignore this email.</p></div>`;

export const sendOtpMail = (to, code, purpose) => {
  const what = purpose === "register" ? "verify your email and create your account" : "reset your password";
  return sendMail({
    to, subject: `${code} is your Lovely Poison code`,
    text: `Your Lovely Poison verification code is ${code}.\nUse it to ${what}. It expires in 1 minute. Never share it with anyone.`,
    html: wrap(`<p>Use this code to ${what}:</p><p style="font-size:34px;letter-spacing:8px;font-weight:bold;margin:16px 0">${code}</p><p>It expires in <b>1 minute</b>. Never share it with anyone.</p>`)
  });
};

export const sendPasswordChangedMail = (to) =>
  sendMail({
    to, subject: "Your Lovely Poison password was updated",
    text: "Your password was successfully updated, and all other devices were signed out. If this wasn't you, reset your password immediately.",
    html: wrap("<p><b>Your password was successfully updated.</b></p><p>All your other devices were signed out. If this wasn't you, reset your password right away.</p>")
  });

export const sendNewLoginMail = (to, { device, ip, country, when }) =>
  sendMail({
    to, subject: "New login detected on your Lovely Poison account",
    text: `New login detected on ${device}${country ? ` near ${country}` : ""} (IP ${ip}) at ${when}.\nIf this wasn't you, reset your password now.`,
    html: wrap(`<p><b>New login detected</b></p><p>Device: ${esc(device)}<br>${country ? `Location: ${esc(country)}<br>` : ""}IP address: ${esc(ip)}<br>Time: ${esc(when)}</p><p>If this wasn't you, <b>reset your password now</b> to secure your account.</p>`)
  });

export const sendCardOpenedMail = (to, { recipient, link }) =>
  sendMail({
    to,
    subject: `${String(recipient).replace(/[\r\n]/g, " ")} just opened your Lovely Poison card 💌`,
    text: `Good news — ${recipient} just opened the card you sent.\n\nSee reactions and views on your dashboard: ${link}\n`,
    html: wrap(`<p>Good news — <b>${esc(recipient)}</b> just opened the card you sent.</p><p><a href="${esc(link)}">See reactions and views on your dashboard</a></p>`)
  });

export const sendCardShareMail = (to, { sender, link }) =>
  sendMail({
    to,
    subject: `${String(sender || "Someone").replace(/[\r\n]/g, " ")} sent you a surprise 💌`,
    text: `${sender || "Someone"} made a Lovely Poison card for you.\n\nOpen it here: ${link}\n`,
    html: wrap(`<p><b>${esc(sender || "Someone")}</b> made a Lovely Poison card for you 💌</p><p><a href="${esc(link)}">Open your surprise</a></p>`)
  });
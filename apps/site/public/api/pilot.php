<?php
/*
 * Pilot form: checks the submission and sends it as one plain-text email. Nothing is stored on
 * the server: no files, no database, no sessions. Then it redirects to the thank-you page, or
 * back to the form if something is missing.
 */

declare(strict_types=1);

ini_set('display_errors', '0');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

const MAIL_TO = 'info@wherefrom.net';
const MAIL_FROM = 'info@wherefrom.net';
const SITE_HOSTS = ['wherefrom.tech', 'www.wherefrom.tech'];
const MAX_BODY_BYTES = 20000;

// Must match the options in apps/site/src/components/PilotForm.astro.
const ROLES = [
    'en' => ['Building surveyor', 'Other expert witness or assessor', 'Law or advisory firm', 'Something else'],
    'de' => ['Bausachverständige/r', 'Andere Sachverständige/r', 'Kanzlei oder Beratung', 'Anderes'],
];

function finish(string $lang, bool $ok): never
{
    if ($lang === 'de') {
        $to = $ok ? '/de/pilot/danke' : '/de/pilot?fehler=1#formular';
    } else {
        $to = $ok ? '/pilot/thanks' : '/pilot?error=1#form';
    }
    header('Location: ' . $to, true, 303);
    exit;
}

/** Reads a text field, drops control characters and cuts it to length. */
function field(string $key, int $max, bool $multiline = false): string
{
    $value = $_POST[$key] ?? '';
    if (!is_string($value) || !mb_check_encoding($value, 'UTF-8')) {
        return '';
    }
    $value = str_replace(["\r\n", "\r"], "\n", $value);
    $value = preg_replace($multiline ? '/[^\P{C}\n\t]/u' : '/\p{C}/u', $multiline ? '' : ' ', $value) ?? '';
    return mb_substr(trim($value), 0, $max);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST', true, 405);
    exit;
}

if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > MAX_BODY_BYTES) {
    http_response_code(413);
    exit;
}

// Only accept posts from the site's own pages.
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && !in_array(parse_url($origin, PHP_URL_HOST), SITE_HOSTS, true)) {
    http_response_code(403);
    exit;
}

$lang = ($_POST['lang'] ?? '') === 'de' ? 'de' : 'en';

// Bots fill the hidden field. Pretend it worked and send nothing.
if (field('company-website', 200) !== '') {
    finish($lang, true);
}

$name = field('name', 120);
$email = field('email', 254);
$role = field('role', 120);
$organisation = field('organisation', 160);
$reports = field('reports', 4000, true);
$consent = ($_POST['consent'] ?? '') === 'yes';

$valid = $name !== ''
    && filter_var($email, FILTER_VALIDATE_EMAIL) !== false
    && in_array($role, ROLES[$lang], true)
    && $consent;

if (!$valid) {
    finish($lang, false);
}

$body = implode("\n", [
    'New pilot interest from wherefrom.tech',
    '',
    'Name: ' . $name,
    'Email: ' . $email,
    'Role: ' . $role,
    'Organisation: ' . ($organisation !== '' ? $organisation : '-'),
    'Page language: ' . $lang,
    'Consent given: ' . gmdate('Y-m-d H:i') . ' UTC',
    '',
    'Reports:',
    $reports !== '' ? $reports : '-',
]);

$headers = implode("\r\n", [
    'From: Wherefrom <' . MAIL_FROM . '>',
    'Reply-To: ' . $email,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
]);

$subject = mb_encode_mimeheader('Pilot interest: ' . $name, 'UTF-8', 'Q');
$sent = mail(MAIL_TO, $subject, $body, $headers, '-f' . MAIL_FROM);

finish($lang, $sent);

<?php
declare(strict_types=1);

// Preview only: Cloudflare's public test secret, accepted by no real widget.
return [
    'turnstile_secret' => '1x0000000000000000000000000000000AA',
    'log_dir' => '/var/preview',
    // Behind the preview proxy all visitors share one address.
    'rate_limit_max' => 100,
];

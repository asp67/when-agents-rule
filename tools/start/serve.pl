#!/usr/bin/env perl
# Serves WAR from its own folder with what macOS and nearly every Linux bring along: no
# Node, no Python, nothing to install. start-mac.command and start-linux.sh run it. The
# same rules as serve.cjs: this computer only, nothing outside the folder, no hidden folders.
#   perl tools/start/serve.pl [--port 8088] [--no-open]
use strict; use warnings;
use Cwd qw(realpath); use File::Basename qw(dirname); use IO::Socket::INET; use POSIX qw(setsid);

my ($port, $open) = (8088, 1);
while (@ARGV) { my $a = shift; if ($a eq '--port') { $port = int(shift || 0) } elsif ($a eq '--no-open') { $open = 0 } }
my $root = realpath(dirname(__FILE__) . '/../..');
my $url = "http://localhost:$port/";
my %mime = (html => 'text/html; charset=utf-8', js => 'text/javascript; charset=utf-8', css => 'text/css; charset=utf-8',
    json => 'application/json; charset=utf-8', jsonl => 'application/x-ndjson; charset=utf-8', md => 'text/markdown; charset=utf-8',
    txt => 'text/plain; charset=utf-8', svg => 'image/svg+xml', png => 'image/png', jpg => 'image/jpeg', webp => 'image/webp',
    gif => 'image/gif', ico => 'image/x-icon', mp4 => 'video/mp4', webm => 'video/webm');
$| = 1; $SIG{CHLD} = 'IGNORE'; $SIG{PIPE} = 'IGNORE';

# The browser gets a session of its own, or closing this window would close it too.
sub open_game {
    return unless $open;
    my $with = $^O eq 'darwin' ? 'open' : 'xdg-open';
    return unless grep { -x "$_/$with" } split /:/, ($ENV{PATH} || '');
    my $pid = fork; return if !defined $pid || $pid;
    setsid(); open STDIN, '<', '/dev/null'; open STDOUT, '>', '/dev/null'; open STDERR, '>', '/dev/null';
    exec $with, $url or exit 1;
}

# Somebody on this port already?
if (my $busy = IO::Socket::INET->new(PeerAddr => '127.0.0.1', PeerPort => $port, Timeout => 2)) {
    my $page = ''; $busy->autoflush(1); print $busy "GET / HTTP/1.0\r\nHost: localhost:$port\r\n\r\n";
    eval { local $SIG{ALRM} = sub { die }; alarm 3; while (read $busy, my $part, 4096) { $page .= $part; last if length $page > 65536 || $page =~ /<title>/ } alarm 0; };
    if ($page =~ /<title>When Agents Rule/) { print "WAR is already running in another window. Opening it in your browser.\n"; open_game(); exit 0 }
    print "Another program is using port $port. Close it, then start WAR again.\n"; exit 1;
}

# The file behind an address, or nothing: as it is spelled, and where it really leads.
sub find_file {
    my $rel = shift; $rel =~ s/[?#].*//s; $rel =~ s/%([0-9A-Fa-f]{2})/chr hex $1/ge; $rel =~ s{^/+}{}; $rel = 'index.html' if $rel eq '';
    return if $rel =~ /[\x00-\x1f:\\~]/ || $rel =~ m{(^|/)\.};
    my $file = realpath("$root/$rel");
    return unless defined $file && -f $file && index($file, "$root/") == 0;
    return if substr($file, length $root) =~ m{/\.};
    return $file;
}
sub answer {
    my $to = shift; my $head = ''; alarm 30;
    while (defined(my $line = <$to>)) { $head .= $line; last if $line =~ /^\r?\n$/ || length $head > 65536 }
    my ($method, $path) = $head =~ m{^(\S+) (\S+) HTTP/} or return;
    my ($host) = $head =~ /^Host:\s*([^\r\n]*)/mi; $host = lc($host || ''); $host =~ s/:\d+$//;
    my ($code, $body, $type) = ('200 OK', '', 'text/plain');
    if (!grep { $_ eq $host } 'localhost', '127.0.0.1', '[::1]') { $code = '403 Forbidden' }      # a foreign name that points here
    elsif ($method ne 'GET' && $method ne 'HEAD') { $code = '405 Method Not Allowed' }
    elsif (defined(my $file = find_file($path)) ) {
        if (open my $in, '<:raw', $file) { local $/; $body = <$in>; $body = '' unless defined $body; close $in; my ($end) = $file =~ /\.([^.\/]+)$/; $type = $mime{lc($end || '')} || 'application/octet-stream' }
        else { $code = '404 Not Found' }
    } else { $code = '404 Not Found' }
    print $to "HTTP/1.1 $code\r\nContent-Type: $type\r\nContent-Length: " . length($body) . "\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n";
    print $to $body if $method ne 'HEAD';
}

my $web = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => $port, Listen => 128, ReuseAddr => 1, Proto => 'tcp')
    or do { print "WAR could not start on port $port: $!\n"; exit 1 };
print "\n  WAR is running at $url\n  Keep this window open while you play. Close it to stop WAR.\n\n";
open_game();
while (1) {
    my $to = $web->accept or next;
    my $pid = fork;      # one process per request: a browser also opens connections it says nothing on
    if (defined $pid && !$pid) { close $web; binmode $to; $to->autoflush(1); answer($to); close $to; POSIX::_exit(0) }
    close $to;
}

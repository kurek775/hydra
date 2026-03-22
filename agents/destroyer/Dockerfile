FROM kalilinux/kali-last-release

RUN apt-get update && apt-get install -y \
    nmap \
    sqlmap \
    ffuf \
    gobuster \
    curl \
    wget \
    python3 \
    python3-pip \
    netcat-traditional \
    dnsutils \
    whois \
    && rm -rf /var/lib/apt/lists/*

RUN pip3 install httpx requests beautifulsoup4 --break-system-packages

# Install nuclei
RUN wget -q https://github.com/projectdiscovery/nuclei/releases/latest/download/nuclei_linux_amd64.zip \
    && unzip nuclei_linux_amd64.zip \
    && mv nuclei /usr/local/bin/ \
    && rm nuclei_linux_amd64.zip

# Mount point for shared session data
VOLUME /sessions

# Run as non-root
RUN useradd -m destroyer
USER destroyer
WORKDIR /home/destroyer

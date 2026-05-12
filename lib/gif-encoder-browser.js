/**
 * Browser-compatible GIF Encoder
 * Adapted from gif-encoder-2 (MIT License)
 * NeuQuant by Anthony Dekker, LZW by Johan Nordberg
 */
(function (global) {
  'use strict';

  // ── NeuQuant ──────────────────────────────────────────────────────────────
  var ncycles = 100, netsize = 256, maxnetpos = netsize - 1;
  var netbiasshift = 4, intbiasshift = 16, intbias = 1 << intbiasshift;
  var gammashift = 10, gamma = 1 << gammashift, betashift = 10;
  var beta = intbias >> betashift, betagamma = intbias << (gammashift - betashift);
  var initrad = netsize >> 3, radiusbiasshift = 6, radiusbias = 1 << radiusbiasshift;
  var initradius = initrad * radiusbias, radiusdec = 30;
  var alphabiasshift = 10, initalpha = 1 << alphabiasshift;
  var radbiasshift = 8, radbias = 1 << radbiasshift;
  var alpharadbshift = alphabiasshift + radbiasshift, alpharadbias = 1 << alpharadbshift;
  var prime1 = 499, prime2 = 491, prime3 = 487, prime4 = 503;
  var minpicturebytes = 3 * prime4;

  function NeuQuant(pixels, samplefac) {
    var network, netindex, bias, freq, radpower;
    function init() {
      network = []; netindex = new Int32Array(256);
      bias = new Int32Array(netsize); freq = new Int32Array(netsize);
      radpower = new Int32Array(netsize >> 3);
      for (var i = 0; i < netsize; i++) {
        var v = (i << (netbiasshift + 8)) / netsize;
        network[i] = new Float64Array([v, v, v, 0]);
        freq[i] = intbias / netsize; bias[i] = 0;
      }
    }
    function unbiasnet() {
      for (var i = 0; i < netsize; i++) {
        network[i][0] >>= netbiasshift; network[i][1] >>= netbiasshift;
        network[i][2] >>= netbiasshift; network[i][3] = i;
      }
    }
    function altersingle(alpha, i, b, g, r) {
      network[i][0] -= (alpha * (network[i][0] - b)) / initalpha;
      network[i][1] -= (alpha * (network[i][1] - g)) / initalpha;
      network[i][2] -= (alpha * (network[i][2] - r)) / initalpha;
    }
    function alterneigh(radius, i, b, g, r) {
      var lo = Math.abs(i - radius), hi = Math.min(i + radius, netsize);
      var j = i + 1, k = i - 1, m = 1, p, a;
      while (j < hi || k > lo) {
        a = radpower[m++];
        if (j < hi) { p = network[j++]; p[0] -= (a*(p[0]-b))/alpharadbias; p[1] -= (a*(p[1]-g))/alpharadbias; p[2] -= (a*(p[2]-r))/alpharadbias; }
        if (k > lo) { p = network[k--]; p[0] -= (a*(p[0]-b))/alpharadbias; p[1] -= (a*(p[1]-g))/alpharadbias; p[2] -= (a*(p[2]-r))/alpharadbias; }
      }
    }
    function contest(b, g, r) {
      var bestd = ~(1 << 31), bestbiasd = bestd, bestpos = -1, bestbiaspos = bestpos;
      for (var i = 0; i < netsize; i++) {
        var n = network[i], dist = Math.abs(n[0]-b)+Math.abs(n[1]-g)+Math.abs(n[2]-r);
        if (dist < bestd) { bestd = dist; bestpos = i; }
        var biasdist = dist - (bias[i] >> (intbiasshift - netbiasshift));
        if (biasdist < bestbiasd) { bestbiasd = biasdist; bestbiaspos = i; }
        var betafreq = freq[i] >> betashift; freq[i] -= betafreq; bias[i] += betafreq << gammashift;
      }
      freq[bestpos] += beta; bias[bestpos] -= betagamma;
      return bestbiaspos;
    }
    function inxbuild() {
      var i, j, p, q, smallpos, smallval, previouscol = 0, startpos = 0;
      for (i = 0; i < netsize; i++) {
        p = network[i]; smallpos = i; smallval = p[1];
        for (j = i+1; j < netsize; j++) { q = network[j]; if (q[1] < smallval) { smallpos = j; smallval = q[1]; } }
        q = network[smallpos];
        if (i !== smallpos) { j=q[0];q[0]=p[0];p[0]=j; j=q[1];q[1]=p[1];p[1]=j; j=q[2];q[2]=p[2];p[2]=j; j=q[3];q[3]=p[3];p[3]=j; }
        if (smallval !== previouscol) {
          netindex[previouscol] = (startpos+i) >> 1;
          for (j = previouscol+1; j < smallval; j++) netindex[j] = i;
          previouscol = smallval; startpos = i;
        }
      }
      netindex[previouscol] = (startpos+maxnetpos) >> 1;
      for (j = previouscol+1; j < 256; j++) netindex[j] = maxnetpos;
    }
    function inxsearch(b, g, r) {
      var a, p, dist, bestd = 1000, best = -1;
      var i = netindex[g], j = i - 1;
      while (i < netsize || j >= 0) {
        if (i < netsize) {
          p = network[i]; dist = p[1]-g;
          if (dist >= bestd) i = netsize;
          else { i++; if (dist < 0) dist = -dist; a = p[0]-b; if (a < 0) a=-a; dist+=a; if (dist < bestd) { a=p[2]-r; if(a<0)a=-a; dist+=a; if(dist<bestd){bestd=dist;best=p[3];} } }
        }
        if (j >= 0) {
          p = network[j]; dist = g-p[1];
          if (dist >= bestd) j = -1;
          else { j--; if (dist < 0) dist=-dist; a=p[0]-b; if(a<0)a=-a; dist+=a; if(dist<bestd){a=p[2]-r;if(a<0)a=-a;dist+=a;if(dist<bestd){bestd=dist;best=p[3];}} }
        }
      }
      return best;
    }
    function learn() {
      var i, lengthcount = pixels.length;
      var alphadec = 30 + (samplefac-1)/3;
      var samplepixels = lengthcount/(3*samplefac);
      var delta = ~~(samplepixels/ncycles);
      var alpha = initalpha, radius = initradius;
      var rad = radius >> radiusbiasshift;
      if (rad <= 1) rad = 0;
      for (i = 0; i < rad; i++) radpower[i] = alpha*(((rad*rad-i*i)*radbias)/(rad*rad));
      var step;
      if (lengthcount < minpicturebytes) { samplefac = 1; step = 3; }
      else if (lengthcount % prime1 !== 0) step = 3*prime1;
      else if (lengthcount % prime2 !== 0) step = 3*prime2;
      else if (lengthcount % prime3 !== 0) step = 3*prime3;
      else step = 3*prime4;
      var b, g, r, j, pix = 0;
      i = 0;
      while (i < samplepixels) {
        b = (pixels[pix] & 0xff) << netbiasshift;
        g = (pixels[pix+1] & 0xff) << netbiasshift;
        r = (pixels[pix+2] & 0xff) << netbiasshift;
        j = contest(b,g,r);
        altersingle(alpha,j,b,g,r);
        if (rad !== 0) alterneigh(rad,j,b,g,r);
        pix += step;
        if (pix >= lengthcount) pix -= lengthcount;
        i++;
        if (delta === 0) delta = 1;
        if (i % delta === 0) {
          alpha -= alpha/alphadec; radius -= radius/radiusdec;
          rad = radius >> radiusbiasshift;
          if (rad <= 1) rad = 0;
          for (j = 0; j < rad; j++) radpower[j] = alpha*(((rad*rad-j*j)*radbias)/(rad*rad));
        }
      }
    }
    function buildColormap() { init(); learn(); unbiasnet(); inxbuild(); }
    function getColormap() {
      var map = [], index = [];
      for (var i = 0; i < netsize; i++) index[network[i][3]] = i;
      var k = 0;
      for (var l = 0; l < netsize; l++) { var j = index[l]; map[k++]=network[j][0]; map[k++]=network[j][1]; map[k++]=network[j][2]; }
      return map;
    }
    this.buildColormap = buildColormap;
    this.getColormap = getColormap;
    this.lookupRGB = inxsearch;
  }

  // ── LZWEncoder ────────────────────────────────────────────────────────────
  var EOF = -1, BITS = 12, HSIZE = 5003;
  var masks = [0x0000,0x0001,0x0003,0x0007,0x000f,0x001f,0x003f,0x007f,0x00ff,0x01ff,0x03ff,0x07ff,0x0fff,0x1fff,0x3fff,0x7fff,0xffff];

  function LZWEncoder(width, height, pixels, colorDepth) {
    var initCodeSize = Math.max(2, colorDepth);
    var accum = new Uint8Array(256), htab = new Int32Array(HSIZE), codetab = new Int32Array(HSIZE);
    var cur_accum, cur_bits = 0, a_count, free_ent = 0, clear_flg = false;
    var g_init_bits, ClearCode, EOFCode, n_bits, maxcode, remaining, curPixel;

    function MAXCODE(n) { return (1<<n)-1; }
    function char_out(c,outs) { accum[a_count++]=c; if(a_count>=254) flush_char(outs); }
    function cl_block(outs) { cl_hash(HSIZE); free_ent=ClearCode+2; clear_flg=true; output(ClearCode,outs); }
    function cl_hash(hsize) { for(var i=0;i<hsize;++i) htab[i]=-1; }
    function nextPixel() { if(remaining===0) return EOF; --remaining; return pixels[curPixel++] & 0xff; }
    function flush_char(outs) { if(a_count>0){outs.writeByte(a_count); outs.writeBytes(accum,0,a_count); a_count=0;} }
    function output(code,outs) {
      cur_accum &= masks[cur_bits];
      if (cur_bits > 0) cur_accum |= code << cur_bits; else cur_accum = code;
      cur_bits += n_bits;
      while (cur_bits >= 8) { char_out(cur_accum & 0xff, outs); cur_accum >>= 8; cur_bits -= 8; }
      if (free_ent > maxcode || clear_flg) {
        if (clear_flg) { maxcode = MAXCODE(n_bits = g_init_bits); clear_flg = false; }
        else { ++n_bits; maxcode = n_bits == BITS ? 1<<BITS : MAXCODE(n_bits); }
      }
      if (code == EOFCode) { while(cur_bits>0){char_out(cur_accum&0xff,outs);cur_accum>>=8;cur_bits-=8;} flush_char(outs); }
    }
    function compress(init_bits, outs) {
      var fcode,c,i,ent,disp,hsize_reg,hshift;
      g_init_bits=init_bits; clear_flg=false; n_bits=g_init_bits; maxcode=MAXCODE(n_bits);
      ClearCode=1<<(init_bits-1); EOFCode=ClearCode+1; free_ent=ClearCode+2; a_count=0;
      ent=nextPixel();
      hshift=0; for(fcode=HSIZE;fcode<65536;fcode*=2) ++hshift; hshift=8-hshift;
      hsize_reg=HSIZE; cl_hash(hsize_reg); output(ClearCode,outs);
      outer_loop: while((c=nextPixel())!=EOF){
        fcode=(c<<BITS)+ent; i=(c<<hshift)^ent;
        if(htab[i]===fcode){ent=codetab[i];continue;}
        else if(htab[i]>=0){disp=hsize_reg-i;if(i===0)disp=1;do{if((i-=disp)<0)i+=hsize_reg;if(htab[i]===fcode){ent=codetab[i];continue outer_loop;}}while(htab[i]>=0);}
        output(ent,outs); ent=c;
        if(free_ent<1<<BITS){codetab[i]=free_ent++;htab[i]=fcode;} else cl_block(outs);
      }
      output(ent,outs); output(EOFCode,outs);
    }
    this.encode = function(outs) {
      outs.writeByte(initCodeSize);
      remaining=width*height; curPixel=0;
      compress(initCodeSize+1, outs);
      outs.writeByte(0);
    };
  }

  // ── ByteArray (browser version) ───────────────────────────────────────────
  function ByteArray() { this.data = []; }
  ByteArray.prototype.getData = function() { return new Uint8Array(this.data); };
  ByteArray.prototype.writeByte = function(val) { this.data.push(val & 0xFF); };
  ByteArray.prototype.writeUTFBytes = function(str) { for(var i=0;i<str.length;i++) this.writeByte(str.charCodeAt(i)); };
  ByteArray.prototype.writeBytes = function(array, offset, length) {
    var len = length !== undefined ? length : array.length;
    var off = offset || 0;
    for(var i=off;i<len;i++) this.writeByte(array[i]);
  };

  // ── GIFEncoder (browser version) ──────────────────────────────────────────
  function GIFEncoder(width, height) {
    this.width = ~~width; this.height = ~~height;
    this.repeat = 0; this.delay = 0; this.dispose = -1;
    this.transparent = null; this.transIndex = 0;
    this.firstFrame = true; this.started = false;
    this.out = new ByteArray();
    this.colorTab = null; this.indexedPixels = null;
    this.colorDepth = null; this.usedEntry = [];
    this.palSize = 7; this.sample = 10;
    this.image = null; this.quantizer = null;
  }
  GIFEncoder.prototype.start = function() {
    this.out.writeUTFBytes('GIF89a');
    this.started = true;
  };
  GIFEncoder.prototype.setDelay = function(ms) { this.delay = Math.round(ms/10); };
  GIFEncoder.prototype.setFrameRate = function(fps) { this.delay = Math.round(100/fps); };
  GIFEncoder.prototype.setRepeat = function(n) { this.repeat = n; };
  GIFEncoder.prototype.setTransparent = function(c) { this.transparent = c; };
  GIFEncoder.prototype.setQuality = function(q) { this.sample = q < 1 ? 1 : q; };
  GIFEncoder.prototype.addFrame = function(imageData) {
    this.image = imageData instanceof ImageData ? imageData.data : imageData;
    this.analyzePixels();
    if (this.firstFrame) { this.writeLSD(); this.writePalette(); if(this.repeat>=0) this.writeNetscapeExt(); }
    this.writeGraphicCtrlExt();
    this.writeImageDesc();
    if (!this.firstFrame) this.writePalette();
    this.writePixels();
    this.firstFrame = false;
  };
  GIFEncoder.prototype.analyzePixels = function() {
    var w=this.width, h=this.height, data=this.image;
    var count=0;
    this.pixels = new Uint8Array(w*h*3);
    for(var i=0;i<h;i++) for(var j=0;j<w;j++) {
      var b=i*w*4+j*4;
      this.pixels[count++]=data[b]; this.pixels[count++]=data[b+1]; this.pixels[count++]=data[b+2];
    }
    var nPix=this.pixels.length/3;
    this.indexedPixels=new Uint8Array(nPix);
    this.quantizer=new NeuQuant(this.pixels, this.sample);
    this.quantizer.buildColormap();
    this.colorTab=this.quantizer.getColormap();
    var k=0;
    for(var j=0;j<nPix;j++) {
      var idx=this.quantizer.lookupRGB(this.pixels[k++]&0xff,this.pixels[k++]&0xff,this.pixels[k++]&0xff);
      this.usedEntry[idx]=true; this.indexedPixels[j]=idx;
    }
    this.pixels=null; this.colorDepth=8; this.palSize=7;
    if(this.transparent!==null) {
      this.transIndex=this.findClosest(this.transparent);
      for(var p=0;p<nPix;p++) if(this.image[p*4+3]===0) this.indexedPixels[p]=this.transIndex;
    }
  };
  GIFEncoder.prototype.findClosest = function(c) {
    if(!this.colorTab) return -1;
    var r=(c&0xff0000)>>16,g=(c&0x00ff00)>>8,b=c&0x0000ff,minpos=0,dmin=256*256*256,len=this.colorTab.length;
    for(var i=0;i<len;){
      var idx=i/3,dr=r-(this.colorTab[i++]&0xff),dg=g-(this.colorTab[i++]&0xff),db=b-(this.colorTab[i++]&0xff),d=dr*dr+dg*dg+db*db;
      if(this.usedEntry[idx]&&d<dmin){dmin=d;minpos=idx;}
    }
    return minpos;
  };
  GIFEncoder.prototype.writeLSD = function() {
    this.writeShort(this.width); this.writeShort(this.height);
    this.out.writeByte(0x80|0x70|0x00|this.palSize); this.out.writeByte(0); this.out.writeByte(0);
  };
  GIFEncoder.prototype.writeGraphicCtrlExt = function() {
    this.out.writeByte(0x21); this.out.writeByte(0xf9); this.out.writeByte(4);
    var transp=0,disp=0;
    if(this.transparent!==null){transp=1;disp=2;}
    if(this.dispose>=0) disp=this.dispose&7;
    disp<<=2;
    this.out.writeByte(0|disp|0|transp); this.writeShort(this.delay); this.out.writeByte(this.transIndex); this.out.writeByte(0);
  };
  GIFEncoder.prototype.writeNetscapeExt = function() {
    this.out.writeByte(0x21); this.out.writeByte(0xff); this.out.writeByte(11);
    this.out.writeUTFBytes('NETSCAPE2.0');
    this.out.writeByte(3); this.out.writeByte(1); this.writeShort(this.repeat); this.out.writeByte(0);
  };
  GIFEncoder.prototype.writeImageDesc = function() {
    this.out.writeByte(0x2c); this.writeShort(0); this.writeShort(0);
    this.writeShort(this.width); this.writeShort(this.height);
    if(this.firstFrame) this.out.writeByte(0); else this.out.writeByte(0x80|0|0|0|this.palSize);
  };
  GIFEncoder.prototype.writePalette = function() {
    this.out.writeBytes(this.colorTab);
    var n=3*256-this.colorTab.length;
    for(var i=0;i<n;i++) this.out.writeByte(0);
  };
  GIFEncoder.prototype.writeShort = function(v) { this.out.writeByte(v&0xff); this.out.writeByte((v>>8)&0xff); };
  GIFEncoder.prototype.writePixels = function() {
    var enc=new LZWEncoder(this.width,this.height,this.indexedPixels,this.colorDepth);
    enc.encode(this.out);
  };
  GIFEncoder.prototype.finish = function() { this.out.writeByte(0x3b); };
  GIFEncoder.prototype.getBytes = function() { return this.out.getData(); };

  global.GIFEncoder = GIFEncoder;
})(typeof window !== 'undefined' ? window : this);

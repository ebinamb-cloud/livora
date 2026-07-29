const fs = require('fs');
const path = require('path');
const files = [
  'src/views/user/profile/address-new.ejs',
  'src/views/user/profile/address-edit.ejs'
];

for (const file of files) {
  let content = fs.readFileSync(file, 'utf8');

  // Insert getError definition after the opening form tag
  if (!content.includes('const getError =')) {
    content = content.replace(/<form[^>]+>/, match => {
      return match + '\n\n<%\nconst getError = (field) => {\n  return typeof errors !== \'undefined\' && errors ? errors.find(err => err.path === field) : null;\n};\n%>\n';
    });
  }

  const fields = ['fullName', 'phone', 'alternatePhone', 'pincode', 'house', 'street', 'landmark', 'city', 'district', 'state'];

  for (const field of fields) {
    // 1. Add error class conditionally to the input/select
    const inputRegex = new RegExp('(name=[\"\\\']' + field + '[\"\\\'][\\s\\S]*?class=[\"\\\'][^\"]*?)(\"|\\\')', 'g');
    content = content.replace(inputRegex, (match, prefix, quote) => {
      if (prefix.includes('<%= getError')) return match; 
      return prefix + ' <%= getError(\'' + field + '\') ? \'error\' : \'\' %>' + quote;
    });
    
    // Also handle stateDisplay which uses id
    if (field === 'state') {
        const stateRegex = /(id=[\"\\\']stateDisplay[\"\\\'][\\s\\S]*?class=[\"\\\'][^\"]*?)(\"|\\\')/g;
        content = content.replace(stateRegex, (match, prefix, quote) => {
          if (prefix.includes('<%= getError')) return match; 
          return prefix + ' <%= getError(\'state\') ? \'error\' : \'\' %>' + quote;
        });
    }
  }
  
  // 2. Replace the field-error <p> for each field
  // To do this reliably, we match the <input> up to its closing >, then whitespace, then optionally <span>s, then <p class="field-error...">
  // EJS tags inside value="" like <%= ... %> contain ">", so we need to match carefully.
  // Instead of matching <input>, we'll match `name="field"` or `id="stateDisplay"`, then anything until `class="field-error`
  for (const field of fields) {
    const ident = field === 'state' ? '(?:name="state"|id="stateDisplay")' : `name="${field}"`;
    const regexStr = `(${ident}[\\s\\S]*?<p class="field-error )(hidden text-xs text-rose-500 mt-1)(">)(</p>)`;
    const regex = new RegExp(regexStr, 'g');
    
    content = content.replace(regex, (match, prefix, cls, suffix, closeTag) => {
        if (prefix.includes('<% if(getError')) return match;
        
        let out = prefix.replace('<p class="field-error ', '') + '\n';
        out += `              <% if(getError('${field}')) { %>\n`;
        out += `                <p class="field-error text-xs text-rose-500 mt-1"><%= getError('${field}').msg %></p>\n`;
        out += `              <% } else { %>\n`;
        out += `                <p class="field-error hidden text-xs text-rose-500 mt-1"></p>\n`;
        out += `              <% } %>`;
        return out;
    });
  }

  fs.writeFileSync(file, content);
  console.log('Updated', file);
}
